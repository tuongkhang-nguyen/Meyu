package com.littleenglishquest;

import static org.springframework.http.HttpStatus.*;

import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.UnaryOperator;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.DependsOn;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

/**
 * One JSON file per child. Classroom stars are counted in memory first and written a moment later, so grading an answer
 * never waits for the database.
 */
@Service
@DependsOn("durableStorage")
class PupilStore {
    record Changed(Pupil pupil) {}
    private record Credit(int stars, int games) {
        Credit plus(Credit other) { return new Credit(stars + other.stars, games + other.games); }
    }

    private static final org.slf4j.Logger LOG = LoggerFactory.getLogger(PupilStore.class);
    private static final int LIMIT = 500;
    private final Path directory;
    private final JsonMapper json;
    private final Clock clock;
    private final DataMaintenance maintenance;
    private final ApplicationEventPublisher events;
    // Taken before the monitor and never while holding it: readers must not wait for the database.
    private final ReentrantLock writing = new ReentrantLock();
    private final Map<UUID, Credit> pending = new HashMap<>();
    private Map<UUID, Pupil> saved;

    @Autowired
    PupilStore(@Value("${quest.data-dir}") String storage, JsonMapper json, Clock clock, DataMaintenance maintenance,
               ApplicationEventPublisher events) {
        this.directory = Path.of(storage).resolve("pupils");
        this.json = json;
        this.clock = clock;
        this.maintenance = maintenance;
        this.events = events;
    }

    synchronized List<Pupil> list() {
        return saved().values().stream().map(this::current)
            .sorted(Comparator.comparing(Pupil::createdAt).thenComparing(Pupil::id)).toList();
    }

    /** Null when the child is unknown. */
    synchronized Pupil find(UUID id) {
        var pupil = id == null ? null : saved().get(id);
        return pupil == null ? null : current(pupil);
    }

    Pupil get(UUID id) {
        var pupil = find(id);
        if (pupil == null) throw new RoomError(NOT_FOUND, "PUPIL_NOT_FOUND");
        return pupil;
    }

    Pupil create(String name, String note, String gender, Pupil.State state) {
        writing.lock();
        try {
            if (list().size() >= LIMIT) throw new RoomError(CONFLICT, "PUPIL_LIMIT");
            return store(Pupil.validate(new Pupil(UUID.randomUUID(), name, note, gender, false, 0, 0, UUID.randomUUID(),
                clock.instant(), state)), new Credit(0, 0));
        } finally { writing.unlock(); }
    }

    Pupil describe(UUID id, UUID revision, String name, String note, boolean archived) {
        return change(id, old -> new Pupil(old.id(), name, note, old.gender(), archived, old.earned(), old.games(),
            nextRevision(old, revision), old.createdAt(), old.state()));
    }

    Pupil saveState(UUID id, UUID revision, Pupil.State state) {
        return change(id, old -> {
            UUID next = nextRevision(old, revision);
            var after = Pupil.validate(new Pupil(old.id(), old.name(), old.note(), old.gender(), old.archived(), old.earned(),
                old.games(), next, old.createdAt(), state));
            KidPrices.requireFair(old.state(), after.state());
            return after;
        });
    }

    Pupil gift(UUID id) { return change(id, old -> old.earn(1, 0)); }

    private static UUID nextRevision(Pupil old, UUID expected) {
        if (!old.revision().equals(expected)) throw new RoomError(CONFLICT, "PUPIL_CHANGED");
        return UUID.randomUUID();
    }

    private Pupil change(UUID id, UnaryOperator<Pupil> edit) {
        Pupil before, after;
        writing.lock();
        try {
            Credit included;
            Pupil draft;
            synchronized (this) {
                before = get(id); // Already includes the stars counted in memory; later ones stay pending.
                included = pending.getOrDefault(id, new Credit(0, 0));
                draft = Pupil.validate(edit.apply(before));
            }
            after = store(draft, included);
        } finally { writing.unlock(); }
        if (!after.equals(before)) events.publishEvent(new Changed(after));
        return after;
    }

    /** Called while a room is locked, so it only touches memory. */
    synchronized void credit(UUID id, int stars, int games) {
        if (stars > 0 || games > 0) pending.merge(id, new Credit(stars, games), Credit::plus);
    }

    @Scheduled(fixedDelay = 2_000)
    void saveCredits() {
        synchronized (this) { if (pending.isEmpty()) return; }
        var read = maintenance.lock.readLock();
        if (!read.tryLock()) return;
        try {
            if (maintenance.startupReady() && !maintenance.recoveryRequired() && !maintenance.deploymentLocked()) flush();
        } catch (RoomError retryLater) {
            LOG.warn("Classroom stars will be saved again shortly ({})", retryLater.code);
        } finally { read.unlock(); }
    }

    @PreDestroy
    void close() { saveCredits(); }

    private void flush() {
        writing.lock();
        try {
            List<UUID> waiting;
            synchronized (this) {
                pending.keySet().removeIf(id -> !saved().containsKey(id)); // A restored backup may not know this child.
                waiting = List.copyOf(pending.keySet());
            }
            for (UUID id : waiting) change(id, UnaryOperator.identity());
        } finally { writing.unlock(); }
    }

    synchronized void invalidate() { saved = null; }

    private Pupil current(Pupil pupil) {
        var credit = pending.get(pupil.id());
        return credit == null ? pupil : pupil.earn(credit.stars(), credit.games());
    }

    private Map<UUID, Pupil> saved() {
        if (saved != null) return saved;
        var loaded = new LinkedHashMap<UUID, Pupil>();
        if (Files.isDirectory(directory)) {
            try (var paths = Files.list(directory)) {
                for (Path path : paths.filter(file -> file.getFileName().toString().endsWith(".json")).toList()) {
                    var pupil = Pupil.validate(json.readValue(Files.readAllBytes(path), Pupil.class));
                    loaded.put(pupil.id(), pupil);
                }
            } catch (IOException | tools.jackson.core.JacksonException | RoomError failure) {
                throw LessonStore.storageError();
            }
        }
        return saved = loaded;
    }

    private Pupil store(Pupil pupil, Credit included) {
        try {
            Files.createDirectories(directory);
            Path temporary = Files.createTempFile(directory, "pupil-", ".tmp");
            try {
                Files.write(temporary, json.writeValueAsBytes(pupil));
                DurableStorage.install(temporary, directory.resolve(pupil.id() + ".json"));
            } finally { Files.deleteIfExists(temporary); }
        } catch (IOException | tools.jackson.core.JacksonException failure) {
            throw LessonStore.storageError();
        }
        synchronized (this) {
            saved().put(pupil.id(), pupil);
            pending.computeIfPresent(pupil.id(), (id, now) -> {
                var left = new Credit(now.stars() - included.stars(), now.games() - included.games());
                return left.stars() > 0 || left.games() > 0 ? left : null;
            });
            return current(pupil);
        }
    }
}
