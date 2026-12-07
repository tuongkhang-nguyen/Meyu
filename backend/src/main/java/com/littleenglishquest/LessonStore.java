package com.littleenglishquest;

import static org.springframework.http.HttpStatus.*;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

@Service
class LessonStore {
    private static final DateTimeFormatter REVIEW_DATE = DateTimeFormatter.ofPattern("dd/MM/uuuu");
    private static final ZoneId REVIEW_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final Path directory;
    private final JsonMapper json;
    private final Clock clock;

    LessonStore(@Value("${quest.data-dir}") String storage, JsonMapper json, Clock clock) {
        this.directory = Path.of(storage).resolve("lessons");
        this.json = json;
        this.clock = clock;
    }

    synchronized List<Lesson.Summary> list() {
        return orderedLessons().stream().map(Lesson::summary).toList();
    }

    synchronized Map<String, Lesson.Picture> pictureSuggestions(List<String> words) {
        var requested = new HashSet<>(words);
        Map<String, Lesson.Picture> suggestions = new LinkedHashMap<>();
        for (Lesson lesson : orderedLessons()) {
            for (Lesson.Card card : lesson.draft().cards()) {
                if (card.picture() == null) continue;
                String word = LessonDecks.key(card.word());
                if (requested.contains(word)) suggestions.putIfAbsent(word, card.picture());
            }
            if (suggestions.size() == requested.size()) break;
        }
        return suggestions;
    }

    synchronized List<Lesson> orderedLessons() {
        try {
            Files.createDirectories(directory);
            try (var paths = Files.list(directory)) {
                return paths.filter(path -> path.getFileName().toString().endsWith(".json"))
                    .map(this::read)
                    .sorted(Comparator.comparing(Lesson::updatedAt).reversed().thenComparing(Lesson::id)).toList();
            }
        } catch (IOException exception) {
            throw storageError();
        }
    }

    synchronized Lesson get(UUID id) {
        Path path = lessonPath(id);
        if (!Files.isRegularFile(path)) {
            throw new RoomError(NOT_FOUND, "LESSON_NOT_FOUND");
        }
        return read(path);
    }

    synchronized Lesson create(Lesson.Draft draft) {
        return write(new Lesson(UUID.randomUUID(), draft, clock.instant(), 1L));
    }

    synchronized Lesson createReview(UUID id, String lessonName, List<Lesson.Card> cards) {
        Path path = lessonPath(id);
        if (Files.isRegularFile(path)) {
            return read(path);
        }
        String prefix = "Ôn: ";
        String suffix = " · " + LocalDate.now(clock.withZone(REVIEW_ZONE)).format(REVIEW_DATE);
        String name = fitName(lessonName, 100 - prefix.length() - suffix.length());
        return write(new Lesson(id, new Lesson.Draft(prefix + name + suffix, "", List.copyOf(cards)), clock.instant(), 1L));
    }

    synchronized Lesson requireRevision(UUID id, Long revision) {
        Lesson current = get(id);
        if (!current.revision().equals(revision)) {
            throw new RoomError(CONFLICT, "LESSON_CHANGED");
        }
        return current;
    }

    synchronized Lesson update(UUID id, Long revision, Lesson.Draft draft) {
        Lesson current = requireRevision(id, revision);
        if (current.draft().equals(draft)) return current;
        return write(new Lesson(id, draft, clock.instant(), current.revision() + 1));
    }

    synchronized Lesson duplicate(UUID id) {
        Lesson.Draft original = get(id).draft();
        String name = original.name().strip();
        String suffix = " (bản sao)";
        if (name.isEmpty()) {
            name = "Bài học";
        }
        return create(new Lesson.Draft(fitName(name, 100 - suffix.length()) + suffix, original.note(), original.cards()));
    }

    synchronized void delete(UUID id, Long revision) {
        requireRevision(id, revision);
        try {
            if (!Files.deleteIfExists(lessonPath(id))) {
                throw new RoomError(NOT_FOUND, "LESSON_NOT_FOUND");
            }
        } catch (IOException exception) {
            throw storageError();
        }
    }

    private Path lessonPath(UUID id) {
        return directory.resolve(id + ".json");
    }

    private static String fitName(String name, int limit) {
        return name.length() <= limit ? name :
            name.substring(0, Character.isHighSurrogate(name.charAt(limit - 1)) ? limit - 1 : limit);
    }

    private Lesson read(Path path) {
        try {
            return json.readValue(Files.readAllBytes(path), Lesson.class);
        } catch (IOException | tools.jackson.core.JacksonException exception) {
            throw storageError();
        }
    }

    private Lesson write(Lesson lesson) {
        ImageReferences.validateLesson(lesson.draft(), id -> LessonImages.exists(directory.resolveSibling("images"), id));
        try {
            Files.createDirectories(directory);
            Path temporary = Files.createTempFile(directory, "lesson-", ".tmp");
            try {
                Files.write(temporary, json.writeValueAsBytes(lesson));
                Files.move(temporary, lessonPath(lesson.id()), StandardCopyOption.ATOMIC_MOVE,
                    StandardCopyOption.REPLACE_EXISTING);
            } finally {
                Files.deleteIfExists(temporary);
            }
            return lesson;
        } catch (IOException | tools.jackson.core.JacksonException exception) {
            throw storageError();
        }
    }

    static RoomError storageError() {
        return new RoomError(INTERNAL_SERVER_ERROR, "STORAGE_ERROR");
    }
}
