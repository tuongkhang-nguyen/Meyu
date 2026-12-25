package com.littleenglishquest;

import static com.littleenglishquest.MigrationRepositories.Table.*;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import com.littleenglishquest.MigrationRepositories.Json;
import com.littleenglishquest.MigrationRepositories.Owner;
import com.littleenglishquest.MigrationRepositories.Row;
import com.littleenglishquest.MigrationRepositories.Table;

final class MigrationProjection {
    @FunctionalInterface interface Sink { void write(Row row) throws SQLException; }
    record ObjectFile(MigrationImageStorage.Key key, LegacyMigrationSource.Image image) {}

    final LegacyMigrationSource source;
    final Owner owner;
    final UUID runId;
    private final Map<UUID, UUID> imageIds = new LinkedHashMap<>();
    private final Map<String, UUID> aliasKeys = new LinkedHashMap<>();
    private final List<ObjectFile> objects;
    private final List<Row> globals;

    MigrationProjection(LegacyMigrationSource source, Owner owner) {
        this.source = source;
        this.owner = owner;
        runId = id("migration", owner.id(), source.inventory.sourceSha256());
        var objects = new ArrayList<ObjectFile>();
        var canonical = new LinkedHashMap<String, UUID>();
        for (var image : source.images) {
            UUID identifier = canonical.putIfAbsent(image.metadata().sha256(), image.id());
            if (identifier == null) {
                identifier = image.id();
                objects.add(new ObjectFile(MigrationImageStorage.Key.image(owner, identifier), image));
            }
            imageIds.put(image.id(), identifier);
        }
        var globals = new ArrayList<Row>();
        for (var image : source.logos) {
            var key = MigrationImageStorage.Key.logo(image.id());
            objects.add(new ObjectFile(key, image));
            var metadata = image.metadata();
            globals.add(Row.of(SYSTEM_LOGO_ASSETS, "id", key.asset(), "object_key", key.path(), "sha256", metadata.sha256(),
                "bytes", metadata.bytes(), "width", metadata.width(), "height", metadata.height(), "mime_type", MigrationImageStorage.MIME));
        }
        if (source.settings != null) {
            var brand = source.settings.branding();
            var appearance = Map.of("branding", Map.of("name", brand.name(), "welcome", brand.welcome(), "palette", brand.palette().name()),
                "theme", source.settings.theme().name(), "reduceMotion", source.settings.reduceMotion(),
                "sound", Map.of("effects", source.settings.sound().effects(), "music", source.settings.sound().music(),
                    "rewardMotion", source.settings.sound().rewardMotion().name()));
            globals.add(Row.of(SYSTEM_SETTINGS, "id", 1, "appearance", new Json(appearance), "logo_id", brand.logoId(),
                "revision", 0L, "storage_generation", id("website",
                    brand.name(), brand.welcome(), brand.palette(), brand.logoId(), source.settings.theme(), source.settings.reduceMotion(), source.settings.sound())));
        }
        source.aliases.forEach(alias -> aliasKeys.put(alias.key(), alias.id()));
        this.objects = List.copyOf(objects);
        this.globals = List.copyOf(globals);
    }

    List<ObjectFile> objects() { return objects; }
    List<Row> globals() { return globals; }

    void privateRows(Sink sink) throws IOException, SQLException {
        for (var object : objects) {
            if (object.key().teacher() == null) continue;
            var metadata = object.image().metadata();
            sink.write(Row.of(IMAGE_ASSETS, "id", object.key().asset(), "object_key", object.key().path(), "sha256", metadata.sha256(),
                "bytes", metadata.bytes(), "width", metadata.width(), "height", metadata.height(), "mime_type", MigrationImageStorage.MIME,
                "status", "READY"));
        }
        for (var mapping : imageIds.entrySet())
            sink.write(Row.of(LEGACY_ID_MAPPINGS, "run_id", runId, "legacy_image_id", mapping.getKey(), "image_id", mapping.getValue()));
        for (int position = 0; position < source.aliases.size(); position++) {
            var alias = source.aliases.get(position);
            sink.write(Row.of(IMAGE_ALIASES, "id", id("alias", owner.id(), alias.key()), "key", alias.key(),
                "name", java.util.Objects.toString(alias.name(), ""), "tags", java.util.Objects.toString(alias.tags(), ""),
                "position", position, "image_id", image(alias.id()), "original_image_id", image(alias.originalId()),
                "legacy_image_id", alias.id(), "legacy_original_id", alias.originalId()));
        }
        for (var file : source.files) {
            if (file.path().startsWith("curricula/")) book(file, sink);
            if (file.path().startsWith("lessons/")) lesson(file, sink);
        }
    }

    private void book(LegacyMigrationSource.FileStamp file, Sink sink) throws IOException, SQLException {
        var book = source.book(file);
        UUID bookId = id("book", owner.id(), book.code().toLowerCase(java.util.Locale.ROOT));
        sink.write(Row.of(CURRICULA, "id", bookId, "code", book.code(), "title", book.info().get("title"),
            "revision", book.revision(), "updated_at", file.bookUpdatedAt().atOffset(ZoneOffset.UTC),
            "fields", new Json(book.info().fields()), "cover_image_id", image(book.info())));
        for (int position = 0; position < book.rows("Units").size(); position++) {
            var row = book.rows("Units").get(position);
            String code = row.get("unit_code");
            sink.write(Row.of(CURRICULUM_UNITS, "curriculum_id", bookId, "id", id("unit", bookId, code), "code", code,
                "position", position, "fields", new Json(row.fields()), "image_id", image(row)));
        }
        for (int position = 0; position < book.rows("Lessons").size(); position++) {
            var row = book.rows("Lessons").get(position);
            String code = row.get("lesson_code");
            sink.write(Row.of(CURRICULUM_LESSONS, "curriculum_id", bookId, "id", id("lesson", bookId, code), "code", code,
                "unit_id", id("unit", bookId, row.get("unit_code")), "position", position, "fields", new Json(row.fields())));
        }
        content(book, bookId, "Grammar", "GRAMMAR", "grammar_code", sink);
        content(book, bookId, "Vocabulary", "VOCABULARY", "vocabulary_code", sink);
        content(book, bookId, "Phonics", "PHONICS", "phonics_code", sink);
        content(book, bookId, "Sentences", "SENTENCE", "sentence_code", sink);
    }

    private void content(Curriculum.Book book, UUID bookId, String sheet, String kind, String key, Sink sink) throws SQLException {
        for (int position = 0; position < book.rows(sheet).size(); position++) {
            var row = book.rows(sheet).get(position);
            String code = row.get(key);
            UUID contentId = id(kind, bookId, code);
            UUID grammar = kind.equals("SENTENCE") && !row.get("grammar_code").isEmpty() ? id("GRAMMAR", bookId, row.get("grammar_code")) : null;
            sink.write(Row.of(CURRICULUM_CONTENT, "curriculum_id", bookId, "id", contentId, "kind", kind, "code", code,
                "position", position, "fields", new Json(row.fields()), "image_id", image(row), "grammar_id", grammar));
            for (int link = 0; link < row.lessons().size(); link++)
                sink.write(Row.of(CURRICULUM_CONTENT_LESSONS, "curriculum_id", bookId, "content_id", contentId,
                    "curriculum_lesson_id", id("lesson", bookId, row.lessons().get(link)), "position", link));
        }
    }

    private void lesson(LegacyMigrationSource.FileStamp file, Sink sink) throws IOException, SQLException {
        var lesson = source.lesson(file);
        var draft = lesson.draft();
        sink.write(Row.of(LESSONS, "id", lesson.id(), "name", text(draft.name()), "note", text(draft.note()),
            "revision", lesson.revision(), "updated_at", lesson.updatedAt().truncatedTo(ChronoUnit.MICROS).atOffset(ZoneOffset.UTC),
            "legacy_empty_draft", draft.cards().isEmpty()));
        for (int position = 0; position < draft.cards().size(); position++) {
            var card = draft.cards().get(position);
            var picture = card.picture();
            UUID asset = picture != null && picture.kind() == Lesson.PictureKind.UPLOAD ? image(UUID.fromString(picture.value())) : null;
            sink.write(Row.of(LESSON_CARDS, "lesson_id", lesson.id(), "position", position, "word", text(card.word()),
                "meaning", text(card.meaning()), "read_prompt", text(card.readPrompt()), "picture_kind", picture == null ? null : picture.kind().name(),
                "picture_value", picture == null ? null : picture.value(), "image_id", asset));
        }
    }

    private UUID image(Curriculum.Row row) { return image(ImageReferences.resolve(row.get("image_key"), aliasKeys)); }
    private UUID image(UUID legacy) {
        if (legacy == null) return null;
        UUID id = imageIds.get(legacy);
        if (id == null) throw new MigrationFailure("IMAGE_REFERENCE_MISSING");
        return id;
    }

    private static String text(String value) { return value == null ? "" : value; }

    static UUID id(Object... parts) {
        var key = new StringBuilder("meyu-mt12a");
        for (Object part : parts) {
            String value = String.valueOf(part);
            key.append(':').append(value.length()).append(':').append(value);
        }
        return UUID.nameUUIDFromBytes(key.toString().getBytes(StandardCharsets.UTF_8));
    }
}
