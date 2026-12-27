package com.littleenglishquest;

import static org.assertj.core.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import tools.jackson.databind.json.JsonMapper;

class DurableStorageTest {
    @TempDir Path temporary;
    private final JsonMapper json = JsonMapper.builder().build();
    private final Clock clock = Clock.systemUTC();
    private final List<DurableStorage> opened = new ArrayList<>();
    private FakeSupabase remote;

    private record Meyu(Path root, DurableStorage database, DataBackupService backups, LessonStore lessons, LessonImages images,
                        CurriculumStore curricula, WebsiteSettingsStore settings) {}

    @BeforeEach void open() throws Exception {
        assumeTrue(FakeSupabase.available(), "Set MEYU_SUPABASE_TEST_DB for real PostgreSQL verification");
        remote = new FakeSupabase();
    }

    @AfterEach void close() {
        opened.forEach(DurableStorage::close);
        if (remote != null) remote.close();
    }

    /** A server with its own disk. A new name is what Render does on every restart. */
    private Meyu server(String disk) throws Exception {
        Path root = Files.createDirectories(temporary.resolve(disk));
        var maintenance = new DataMaintenance(root.toString());
        var database = new DurableStorage(remote.config(), maintenance, json);
        opened.add(database);
        var images = new LessonImages(root.toString());
        var lessons = new LessonStore(root.toString(), json, clock);
        var curricula = new CurriculumStore(root.toString(), json, images, lessons);
        var settings = new WebsiteSettingsStore(root.toString(), json);
        var backups = new DataBackupService(maintenance, json, new RoomService(clock, Duration.ofHours(1), Duration.ZERO, event -> {}),
            new CurriculumPdfImports(curricula, clock, maintenance), settings, images,
            new PupilStore(root.toString(), json, clock, maintenance, event -> {}), clock, 8_000_000, 16_000_000, 200, Duration.ofSeconds(60));
        database.connect();
        backups.loadFromDatabase();
        return new Meyu(root, database, backups, lessons, images, curricula, settings);
    }

    private static MockMultipartFile picture(int color) throws IOException {
        var image = new BufferedImage(40, 30, BufferedImage.TYPE_INT_RGB);
        image.setRGB(3, 3, color);
        var bytes = new ByteArrayOutputStream();
        ImageIO.write(image, "PNG", bytes);
        return new MockMultipartFile("image", "a.png", "image/png", bytes.toByteArray());
    }

    private static Lesson.Draft draft(String name, UUID image) {
        return new Lesson.Draft(name, "", List.of(new Lesson.Card("cat", "mèo",
            new Lesson.Picture(Lesson.PictureKind.UPLOAD, image.toString()), "")));
    }

    @Test
    void everythingSavedSurvivesAnEmptyDiskAndImagesLoadOnlyWhenUsed() throws Exception {
        var first = server("first");
        UUID image = UUID.fromString(first.images().upload(picture(1)).value());
        var kept = first.lessons().create(draft("Animals", image));
        var changed = first.lessons().update(kept.id(), kept.revision(), draft("Animals 2", image));
        var gone = first.lessons().create(new Lesson.Draft("Old", "", List.of()));
        first.lessons().delete(gone.id(), gone.revision());
        var asset = first.curricula().upload("Pen", "Pen", "", picture(2));
        UUID logo = first.settings().uploadLogo(picture(3));
        first.settings().saveIdentity(new WebsiteSettings.Identity("Lớp cô Mai", "Xin chào", logo));

        var second = server("second");
        assertThat(second.lessons().list()).extracting(Lesson.Summary::name).containsExactly("Animals 2");
        assertThat(second.lessons().get(kept.id())).isEqualTo(changed);
        assertThat(second.settings().get()).isEqualTo(first.settings().get());
        assertThat(second.curricula().uploadedImageIds()).containsEntry("Pen", asset.id());
        // Catalogue questions are answered without spending bandwidth.
        assertThat(second.images().exists(image)).isTrue();
        assertThat(second.images().fingerprint(image)).isEqualTo(first.images().fingerprint(image));
        assertThat(second.backups().status().data().imageCount()).isEqualTo(3);
        assertThat(remote.downloads.get()).isZero();
        assertThat(second.images().get(image)).hasSameBinaryContentAs(first.images().get(image));
        assertThat(second.settings().publicLogo()).exists();
        second.images().get(image);
        assertThat(remote.downloads.get()).isEqualTo(2);
        assertThatThrownBy(() -> second.images().get(UUID.randomUUID())).hasMessage("IMAGE_NOT_FOUND");
    }

    @Test
    void aFailedSaveIsReportedAndLeavesTheEarlierVersionEverywhere() throws Exception {
        var meyu = server("first");
        var lesson = meyu.lessons().create(new Lesson.Draft("Before", "", List.of()));
        FakeSupabase.sql("ALTER TABLE meyu_runtime.files RENAME TO unavailable");
        assertThatThrownBy(() -> meyu.lessons().update(lesson.id(), lesson.revision(), new Lesson.Draft("After", "", List.of())))
            .hasMessage("STORAGE_ERROR");
        assertThatThrownBy(() -> meyu.lessons().delete(lesson.id(), lesson.revision())).hasMessage("STORAGE_ERROR");
        FakeSupabase.sql("ALTER TABLE meyu_runtime.unavailable RENAME TO files");
        assertThat(meyu.lessons().get(lesson.id())).isEqualTo(lesson);

        remote.rejectUploads = true;
        assertThatThrownBy(() -> meyu.images().upload(picture(4))).hasMessage("STORAGE_ERROR");
        try (var files = Files.list(meyu.root().resolve("images"))) { assertThat(files).isEmpty(); }
        remote.rejectUploads = false;

        var saved = meyu.lessons().update(lesson.id(), lesson.revision(), new Lesson.Draft("After", "", List.of()));
        assertThat(server("second").lessons().get(lesson.id())).isEqualTo(saved);
    }

    @Test
    void aServerThatMissedAChangeCannotOverwriteItAndCatchesUp() throws Exception {
        var old = server("old");
        var lesson = old.lessons().create(new Lesson.Draft("Shared", "", List.of()));
        var next = server("next");
        var newer = next.lessons().update(lesson.id(), lesson.revision(), new Lesson.Draft("Newer", "", List.of()));
        assertThatThrownBy(() -> old.lessons().update(lesson.id(), lesson.revision(), new Lesson.Draft("Stale", "", List.of())))
            .hasMessage("STORAGE_GENERATION_CONFLICT");
        assertThatThrownBy(() -> old.images().upload(picture(5))).hasMessage("STORAGE_GENERATION_CONFLICT");
        old.backups().reloadIfChangedElsewhere();
        assertThat(old.lessons().get(lesson.id())).isEqualTo(newer);
        old.lessons().create(new Lesson.Draft("Works again", "", List.of()));
        assertThat(server("last").lessons().list()).extracting(Lesson.Summary::name).containsExactlyInAnyOrder("Newer", "Works again");
    }

    @Test
    void zipFromAColdDiskIsCompleteAndAFailedRestoreChangesNothing() throws Exception {
        var source = server("source");
        UUID image = UUID.fromString(source.images().upload(picture(6)).value());
        source.lessons().create(draft("In the ZIP", image));
        var cold = server("cold");
        var zip = new ByteArrayOutputStream();
        cold.backups().download("teacher", cold.backups().prepareDownload("teacher").token(), (name, bytes) -> zip);

        UUID added = UUID.fromString(cold.images().upload(picture(7)).value());
        cold.lessons().create(draft("After the ZIP", added));
        FakeSupabase.sql("ALTER TABLE meyu_runtime.files RENAME TO unavailable");
        assertThatThrownBy(() -> restore(cold, zip.toByteArray())).hasMessage("BACKUP_ROLLED_BACK");
        FakeSupabase.sql("ALTER TABLE meyu_runtime.unavailable RENAME TO files");
        assertThat(cold.lessons().list()).hasSize(2);
        assertThat(server("unchanged").lessons().list()).hasSize(2);

        int uploads = remote.uploads.get();
        restore(cold, zip.toByteArray());
        assertThat(remote.uploads.get()).isEqualTo(uploads);
        cold.lessons().create(new Lesson.Draft("Still writable", "", List.of()));
        var restarted = server("restarted");
        assertThat(restarted.lessons().list()).extracting(Lesson.Summary::name).containsExactlyInAnyOrder("In the ZIP", "Still writable");
        assertThat(restarted.images().get(image)).exists();
        assertThat(restarted.images().exists(added)).isFalse();
    }

    private static void restore(Meyu meyu, byte[] zip) {
        var preview = meyu.backups().preview("teacher", "Meyu.zip", new java.io.ByteArrayInputStream(zip), zip.length);
        meyu.backups().restore("teacher", preview.token());
    }

    @Test
    void existingLocalDataIsNeverOverwrittenButCanFillAnEmptyProject() throws Exception {
        Path root = Files.createDirectories(temporary.resolve("local"));
        var plain = new LessonStore(root.toString(), json, clock);
        plain.create(new Lesson.Draft("Only here", "", List.of()));
        var other = server("other");
        other.lessons().create(new Lesson.Draft("Online", "", List.of()));
        assertThatThrownBy(() -> server("local")).hasMessage("BACKUP_IO");
        opened.getLast().close();
        assertThat(plain.list()).extracting(Lesson.Summary::name).containsExactly("Only here");
    }

    @Test
    void rejectsUnsafeConfigurationWithoutRepeatingSecrets() {
        String key = "sb_secret_value";
        for (var bad : List.of(
                new String[] {"postgresql://u@db.example:6543/postgres", "https://x.supabase.co"},
                new String[] {"postgresql://u:typed-password@db.example:5432/postgres", "https://x.supabase.co"},
                new String[] {"postgresql://u:[YOUR-PASSWORD]@db.example:5432/postgres", "https://x.supabase.co"},
                new String[] {"", "https://x.supabase.co"},
                new String[] {"postgresql://u@db.example:5432/postgres", "http://x.supabase.co"}))
            assertThatThrownBy(() -> DurableStorage.Config.of(bad[0], "db-password", bad[1], key))
                .isInstanceOf(IllegalStateException.class).message()
                .doesNotContain("typed-password").doesNotContain("db-password").doesNotContain(key);
        var valid = DurableStorage.Config.of("postgresql://postgres.ref@pooler.example:5432/postgres", "db-password", "https://x.supabase.co/", key);
        assertThat(valid.jdbcUrl()).isEqualTo("jdbc:postgresql://pooler.example:5432/postgres?sslmode=require");
        assertThat(valid.toString()).doesNotContain("db-password").doesNotContain(key);
    }
}
