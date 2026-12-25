package com.littleenglishquest;

import static org.assertj.core.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

class PostgresMigrationTest {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final long OBJECT_LIMIT = 16L << 20;
    private static final UUID LOGO = UUID.fromString("1a2a0000-0000-4000-8000-000000000001");
    private static PostgresMigrationDatabase db;
    private static LegacyPostgresMigration migration;
    @TempDir Path temporary;

    @BeforeAll
    static void connect() throws SQLException {
        String url = System.getenv("MEYU_PG_TEST_URL");
        assumeTrue(url != null && !url.isBlank(), "Set MEYU_PG_TEST_URL for real PostgreSQL verification");
        db = new PostgresMigrationDatabase(url, System.getenv("MEYU_PG_TEST_USER"), System.getenv("MEYU_PG_TEST_PASSWORD"),
            System.getenv("MEYU_PG_TEST_DB"), 2);
        int first = db.schema();
        assertThat(first).isBetween(0, 1);
        if ("true".equals(System.getenv("MEYU_PG_TEST_EXPECT_FRESH"))) assertThat(first).isEqualTo(1);
        assertThat(db.schema()).isZero();
        assertThat(value("SELECT count(*) FROM meyu.flyway_schema_history WHERE version='1' AND success")).isEqualTo(1L);
        migration = new LegacyPostgresMigration(db, JSON);
    }

    @AfterAll static void disconnect() { if (db != null) db.close(); }

    @Test
    void dryRunApplyAndReconcilePreserveRelationsImagesAndLegacyDrafts() throws Exception {
        var input = fixture(true);
        var first = owner();
        var second = owner();
        try (var source = source(input.root()); var storage = storage()) {
            var data = new MigrationProjection(source, first);
            var other = new MigrationProjection(source, second);
            assertThat(migration.dryRun(data)).isEqualTo("EMPTY_TARGET");
            assertThat(value("SELECT count(*) FROM meyu.teachers WHERE id=?", first.id())).isEqualTo(0L);
            assertThat(Files.exists(temporary.resolve("objects"))).isFalse();
            assertThatThrownBy(() -> migration.apply(data, "incorrect", storage)).hasMessage("SOURCE_CONFIRMATION_MISMATCH");
            var expected = migration.apply(data, source.inventory.sourceSha256(), storage);
            assertThat(expected.verifiedObjects()).isEqualTo(3);
            assertThat(migration.apply(data, source.inventory.sourceSha256(), storage)).isEqualTo(expected);
            assertThat(migration.dryRun(data)).isEqualTo("COMMITTED_DATA_MATCHES");
            assertThat(migration.apply(other, source.inventory.sourceSha256(), storage)).isEqualTo(expected);
            assertThat(value("SELECT count(*) FROM meyu.curricula WHERE teacher_id IN (?,?) AND code='Demo'", first.id(), second.id())).isEqualTo(2L);
            assertThat(value("SELECT count(*) FROM meyu.image_aliases WHERE teacher_id IN (?,?) AND key='PenImage'", first.id(), second.id())).isEqualTo(2L);
            assertThat(value("SELECT count(*) FROM meyu.teacher_credentials WHERE teacher_id=?", first.id())).isEqualTo(0L);
            assertThat(value("SELECT migration_only FROM meyu.teachers WHERE id=?", first.id())).isEqualTo(true);
            assertThat(value("SELECT status FROM meyu.teachers WHERE id=?", first.id())).isEqualTo("LOCKED");
            assertThat(value("SELECT revision FROM meyu.curricula WHERE teacher_id=?", first.id())).isEqualTo(7L);
            assertThat(value("SELECT revision FROM meyu.lessons WHERE teacher_id=? AND id=?", first.id(), input.emptyLesson())).isEqualTo(4L);
            assertThat(value("SELECT legacy_empty_draft FROM meyu.lessons WHERE teacher_id=? AND id=?", first.id(), input.emptyLesson())).isEqualTo(true);
            assertThat(value("SELECT count(*) FROM meyu.legacy_id_mappings WHERE teacher_id=?", first.id())).isEqualTo(3L);
            assertThat(value("SELECT legacy_original_id FROM meyu.image_aliases WHERE teacher_id=?", first.id())).isEqualTo(input.original());
            assertThat(value("SELECT logo_id FROM meyu.system_settings WHERE id=1")).isEqualTo(LOGO);
            assertThat(value("SELECT count(*) FROM meyu.curriculum_content_lessons WHERE teacher_id=?", first.id())).isEqualTo(6L);
            assertThat(value("""
                SELECT fields->>'pdf_source_sha256' FROM meyu.curriculum_content
                WHERE teacher_id=? AND kind='VOCABULARY'
                """, first.id())).isEqualTo("a".repeat(64));
            assertThat(migration.verify(data, storage)).isEqualTo(expected);
            try (var reread = source(input.root())) {
                assertThat(reread.inventory).isEqualTo(source.inventory);
            }
            execute("UPDATE meyu.lessons SET note='Teacher edit' WHERE teacher_id=? AND id=?", first.id(), input.emptyLesson());
            assertThatThrownBy(() -> migration.apply(data, source.inventory.sourceSha256(), storage)).hasMessage("CONTENT_DRIFT_LESSONS");
            assertThat(value("SELECT note FROM meyu.lessons WHERE teacher_id=? AND id=?", first.id(), input.emptyLesson())).isEqualTo("Teacher edit");
        }
    }

    @Test
    void databaseRejectsCrossOwnerImagesAndCrossBookLinksAndDiscriminatesGrammar() throws Exception {
        var first = owner();
        var second = owner();
        var book = UUID.randomUUID();
        var otherBook = UUID.randomUUID();
        var image = UUID.randomUUID();
        var vocabulary = UUID.randomUUID();
        var unit = UUID.randomUUID();
        var childLesson = UUID.randomUUID();
        execute("INSERT INTO meyu.teachers(id,display_name,status) VALUES (?,'A','LOCKED'),(?,'B','LOCKED')", first.id(), second.id());
        execute("INSERT INTO meyu.image_assets(teacher_id,id,object_key,sha256,bytes,mime_type,width,height,status) VALUES (?,?,?,?,24,'image/png',1,1,'READY')",
            second.id(), image, MigrationImageStorage.Key.image(second, image).path(), "b".repeat(64));
        expectState("23503", () -> execute("""
            INSERT INTO meyu.image_aliases(teacher_id,id,key,name,tags,position,image_id) VALUES (?,?,'alias','Alias','',0,?)
            """, first.id(), UUID.randomUUID(), image));
        expectState("23503", () -> execute("""
            INSERT INTO meyu.curricula(teacher_id,id,code,title,revision,updated_at,fields,cover_image_id)
            VALUES (?,?,'a','A',0,now(),'{}',?)
            """, first.id(), book, image));
        execute("""
            INSERT INTO meyu.curricula(teacher_id,id,code,title,revision,updated_at,fields)
            VALUES (?,?,'Demo','Demo',0,now(),'{}'),(?,?,'Other','Other',0,now(),'{}')
            """, first.id(), book, first.id(), otherBook);
        expectState("23505", () -> execute("""
            INSERT INTO meyu.curricula(teacher_id,id,code,title,revision,updated_at,fields)
            VALUES (?,?,'dEMO','Demo',0,now(),'{}')
            """, first.id(), UUID.randomUUID()));
        execute("""
            INSERT INTO meyu.curriculum_units(teacher_id,curriculum_id,id,code,position,fields)
            VALUES (?,?,?,'Unit',0,'{}'),(?,?,?,'unit',1,'{}')
            """, first.id(), otherBook, unit, first.id(), otherBook, UUID.randomUUID());
        execute("""
            INSERT INTO meyu.curriculum_lessons(teacher_id,curriculum_id,id,unit_id,code,position,fields)
            VALUES (?,?,?,?,'L',0,'{}')
            """, first.id(), otherBook, childLesson, unit);
        execute("""
            INSERT INTO meyu.curriculum_content(teacher_id,curriculum_id,id,kind,code,position,fields)
            VALUES (?,?,?,'VOCABULARY','word',0,'{}')
            """, first.id(), book, vocabulary);
        expectState("23503", () -> execute("""
            INSERT INTO meyu.curriculum_content_lessons(teacher_id,curriculum_id,content_id,curriculum_lesson_id,position)
            VALUES (?,?,?,?,0)
            """, first.id(), book, vocabulary, childLesson));
        expectState("23503", () -> execute("""
            INSERT INTO meyu.curriculum_content(teacher_id,curriculum_id,id,kind,code,position,fields,grammar_id)
            VALUES (?,?,?,'SENTENCE','sentence',0,'{}',?)
            """, first.id(), book, UUID.randomUUID(), vocabulary));
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void uploadOrLateDatabaseConflictDoesNotPublishReadyRows(boolean databaseConflict) throws Exception {
        var input = fixture(false);
        var owner = owner();
        try (var source = source(input.root()); var storage = storage()) {
            var plan = new MigrationProjection(source, owner);
            var failed = new MigrationImageStorage() {
                int uploads;
                @Override public void upload(Key key, Path file, Metadata expected) throws IOException {
                    if (++uploads > 1 && !databaseConflict) throw new IOException("Synthetic upload failure");
                    storage.upload(key, file, expected);
                    if (uploads > 1 && databaseConflict) {
                        try {
                            execute("INSERT INTO meyu.lessons(teacher_id,id,name,note,revision,updated_at) VALUES (?,?,'Late edit','',0,now())",
                                owner.id(), UUID.randomUUID());
                        } catch (SQLException unexpected) { throw new AssertionError(unexpected); }
                    }
                }
                @Override public InputStream open(Key key) throws IOException { return storage.open(key); }
                @Override public Optional<Metadata> metadata(Key key) throws IOException { return storage.metadata(key); }
                @Override public void delete(Key key, Metadata expected) { throw new AssertionError("Never delete in migration"); }
                @Override public Optional<URI> temporaryUrl(Key key, Duration ttl) { return Optional.empty(); }
            };
            var failure = assertThatThrownBy(() -> migration.apply(plan, source.inventory.sourceSha256(), failed));
            if (databaseConflict) failure.hasMessage("TARGET_HAS_PRIVATE_DATA");
            else failure.isInstanceOf(IOException.class);
            assertThat(value("SELECT count(*) FROM meyu.image_assets WHERE teacher_id=?", owner.id())).isEqualTo(0L);
            assertThat(value("SELECT count(*) FROM meyu.storage_operations WHERE teacher_id=? AND state='VERIFIED'", owner.id()))
                .isEqualTo(databaseConflict ? 2L : 1L);
            assertThat(value("SELECT status FROM meyu.migration_runs WHERE target_teacher_id=?", owner.id())).isEqualTo("FAILED");
            if (databaseConflict) {
                assertThat(value("SELECT name FROM meyu.lessons WHERE teacher_id=?", owner.id())).isEqualTo("Late edit");
                assertThatThrownBy(() -> migration.apply(plan, source.inventory.sourceSha256(), storage)).hasMessage("TARGET_HAS_PRIVATE_DATA");
                return;
            }
            assertThat(migration.dryRun(plan)).isEqualTo("RESUMABLE");
            assertThat(migration.apply(plan, source.inventory.sourceSha256(), storage).verifiedObjects()).isEqualTo(2);
            assertThat(value("SELECT count(*) FROM meyu.image_assets WHERE teacher_id=? AND status='READY'", owner.id())).isEqualTo(2L);
        }
    }

    @Test
    void targetValidationDistinguishesOtherSourceAndPreexistingPrivateRows() throws Exception {
        var input = fixture(false);
        var owner = owner();
        execute("INSERT INTO meyu.teachers(id,display_name,status) VALUES (?,'Fixture','LOCKED')", owner.id());
        execute("INSERT INTO meyu.lessons(teacher_id,id,name,note,revision,updated_at) VALUES (?,?,'Existing','',0,now())",
            owner.id(), UUID.randomUUID());
        try (var source = source(input.root()); var storage = storage()) {
            var plan = new MigrationProjection(source, owner);
            assertThatThrownBy(() -> migration.dryRun(plan)).hasMessage("TARGET_HAS_PRIVATE_DATA");
            assertThatThrownBy(() -> migration.apply(plan, source.inventory.sourceSha256(), storage)).hasMessage("TARGET_HAS_PRIVATE_DATA");
            assertThat(Files.exists(temporary.resolve("objects"))).isFalse();
            var migratedOwner = owner();
            migration.apply(new MigrationProjection(source, migratedOwner), source.inventory.sourceSha256(), storage);
            Path file = input.root().resolve("lessons/" + input.emptyLesson() + ".json");
            var migrated = JSON.readValue(file.toFile(), Lesson.class);
            write(file, new Lesson(migrated.id(), new Lesson.Draft("Updated", "", List.of()), migrated.updatedAt(), 5L));
            try (var changed = source(input.root())) {
                assertThatThrownBy(() -> migration.dryRun(new MigrationProjection(changed, migratedOwner)))
                    .hasMessage("TARGET_BOUND_TO_DIFFERENT_SOURCE");
            }
        }
    }

    private LegacyMigrationSource source(Path path) throws IOException {
        Path scratch = Files.createDirectories(temporary.resolve("staging"));
        return LegacyMigrationSource.open(path, scratch, JSON, LegacyMigrationSource.Limits.DEFAULT);
    }

    private MigrationImageStorage.Local storage() { return new MigrationImageStorage.Local(temporary.resolve("objects"), OBJECT_LIMIT); }
    private static MigrationRepositories.Owner owner() { return new MigrationRepositories.Owner(UUID.randomUUID()); }

    private record Fixture(Path root, UUID original, UUID emptyLesson) {}

    private Fixture fixture(boolean settings) throws IOException {
        Path root = temporary.resolve("legacy");
        UUID image = UUID.randomUUID(), original = UUID.randomUUID(), duplicate = UUID.randomUUID();
        png(root.resolve("images/" + image + ".png"), 0xff227777);
        png(root.resolve("images/" + original + ".png"), 0xffaa6622);
        Files.copy(root.resolve("images/" + image + ".png"), root.resolve("images/" + duplicate + ".png"));
        write(root.resolve("curriculum-images.json"), new CurriculumStore.Assets(List.of(
            new CurriculumStore.Asset("PenImage", "Pen", "demo", image, original))));
        if (settings) {
            png(root.resolve("website-logos/" + LOGO + ".png"), 0xff669944);
            write(root.resolve("website-settings.json"), WebsiteSettings.defaults()
                .withIdentity(new WebsiteSettings.Identity("MeYu", "Welcome", LOGO)));
        }
        var book = Curriculum.normalize(new Curriculum.Book(7,
            row(Map.of("curriculum_code", "Demo", "title", "Demo", "image_key", "PenImage")), Map.of(
                "Units", List.of(row(Map.of("unit_code", "U1", "title", "Unit", "unit_type", "STANDARD", "sort_order", "1"))),
                "Lessons", List.of(lesson("Z", "1"), lesson("A", "2")),
                "Grammar", List.of(row(Map.of("grammar_code", "G", "title", "Questions", "pattern", "Is it a pen?"), "Z")),
                "Vocabulary", List.of(row(Map.of("vocabulary_code", "V", "word", "pen", "meaning", "bút", "read_prompt", "Find the pen.",
                    "image_key", "PenImage", "pdf_source_sha256", "a".repeat(64), "pdf_page", "2", "crop_x", ".1234"), "A", "Z")),
                "Phonics", List.of(row(Map.of("phonics_code", "P", "sound", "p", "word", "pen"), "A")),
                "Sentences", List.of(row(Map.of("sentence_code", "S", "grammar_code", "G", "prompt", "Is it a ___?",
                    "answer", "pen", "accepted_answers", "pen|a pen"), "Z", "A")))));
        write(root.resolve("curricula/book-demo.json"), book);
        UUID empty = UUID.randomUUID();
        Instant at = Instant.parse("2026-01-01T12:00:00Z");
        write(root.resolve("lessons/" + empty + ".json"), new Lesson(empty, new Lesson.Draft("Empty", "", List.of()), at, 4L));
        UUID custom = UUID.randomUUID();
        write(root.resolve("lessons/" + custom + ".json"), new Lesson(custom, new Lesson.Draft("Words", "", List.of(
            new Lesson.Card("pen", "bút", new Lesson.Picture(Lesson.PictureKind.UPLOAD, image.toString()), "Find the pen."),
            new Lesson.Card("dog", "chó", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a1"), ""))), at, 3L));
        return new Fixture(root, original, empty);
    }

    private static Curriculum.Row row(Map<String, String> fields, String... lessons) { return new Curriculum.Row(fields, List.of(lessons)); }
    private static Curriculum.Row lesson(String code, String position) {
        return row(Map.of("lesson_code", code, "unit_code", "U1", "title", code, "lesson_type", "WORDS", "sort_order", position));
    }
    private static void write(Path file, Object data) throws IOException {
        Files.createDirectories(file.getParent());
        JSON.writeValue(file.toFile(), data);
    }
    private static void png(Path file, int color) throws IOException {
        Files.createDirectories(file.getParent());
        var image = new BufferedImage(8, 6, BufferedImage.TYPE_INT_RGB);
        image.setRGB(1, 1, color);
        assertThat(ImageIO.write(image, "png", file.toFile())).isTrue();
    }
    private static void expectState(String state, ThrowingCallable call) {
        assertThatThrownBy(call).isInstanceOfSatisfying(SQLException.class, failure -> assertThat(failure.getSQLState()).isEqualTo(state));
    }
    private static void execute(String sql, Object... values) throws SQLException {
        try (var connection = db.connection(); var query = connection.prepareStatement(sql)) {
            for (int i = 0; i < values.length; i++) query.setObject(i + 1, values[i]);
            query.executeUpdate();
        }
    }
    private static Object value(String sql, Object... values) throws SQLException {
        try (var connection = db.connection(); var query = connection.prepareStatement(sql)) {
            for (int i = 0; i < values.length; i++) query.setObject(i + 1, values[i]);
            try (var rows = query.executeQuery()) {
                assertThat(rows.next()).isTrue();
                return rows.getObject(1);
            }
        }
    }
}
