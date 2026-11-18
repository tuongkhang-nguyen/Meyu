package com.littleenglishquest;

import static org.springframework.http.HttpStatus.*;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

@Service
class LessonStore {
    private final Path directory;
    private final JsonMapper json;
    private final Clock clock;

    LessonStore(@Value("${quest.data-dir}") String storage, JsonMapper json, Clock clock) {
        this.directory = Path.of(storage).resolve("lessons");
        this.json = json;
        this.clock = clock;
    }

    synchronized List<Lesson.Summary> list() {
        try {
            Files.createDirectories(directory);
            try (var paths = Files.list(directory)) {
                return paths.filter(path -> path.getFileName().toString().endsWith(".json"))
                    .map(this::read).map(Lesson::summary)
                    .sorted(Comparator.comparing(Lesson.Summary::updatedAt).reversed()
                        .thenComparing(Lesson.Summary::id)).toList();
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
        return write(new Lesson(UUID.randomUUID(), draft, clock.instant()));
    }

    synchronized Lesson update(UUID id, Lesson.Draft draft) {
        if (!Files.isRegularFile(lessonPath(id))) {
            throw new RoomError(NOT_FOUND, "LESSON_NOT_FOUND");
        }
        return write(new Lesson(id, draft, clock.instant()));
    }

    synchronized Lesson duplicate(UUID id) {
        Lesson.Draft original = get(id).draft();
        String name = original.name().strip();
        String suffix = " (bản sao)";
        if (name.isEmpty()) {
            name = "Bài học";
        }
        int limit = 100 - suffix.length();
        if (name.length() > limit) {
            name = name.substring(0, Character.isHighSurrogate(name.charAt(limit - 1)) ? limit - 1 : limit);
        }
        return create(new Lesson.Draft(name + suffix, original.note(), original.cards()));
    }

    synchronized void delete(UUID id) {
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

    private Lesson read(Path path) {
        try {
            return json.readValue(Files.readAllBytes(path), Lesson.class);
        } catch (IOException | tools.jackson.core.JacksonException exception) {
            throw storageError();
        }
    }

    private Lesson write(Lesson lesson) {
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
