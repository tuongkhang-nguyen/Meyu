package com.littleenglishquest;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.json.JsonMapper;

class DataBackupTest {
    @TempDir Path temporary;
    private final Clock clock = Clock.systemUTC();
    private final JsonMapper json = JsonMapper.builder().build();
    private static final String BASE = "/api/admin/backup";

    private record Installation(DataMaintenance paths, DataBackupService service, RoomService rooms, LessonStore lessons,
                                CurriculumStore curricula, LessonImages images, WebsiteSettingsStore settings) {}

    private Installation install(String name) {
        String root = temporary.resolve(name).toString();
        var paths = new DataMaintenance(root);
        var images = new LessonImages(root);
        var lessons = new LessonStore(root, json, clock);
        var curricula = new CurriculumStore(root, json, images, lessons);
        var settings = new WebsiteSettingsStore(root, json);
        var rooms = new RoomService(clock, Duration.ofHours(2), Duration.ZERO, event -> {});
        var imports = new CurriculumPdfImports(curricula, clock, paths);
        var service = new DataBackupService(paths, json, rooms, imports, settings, images, new PupilStore(root, json, clock, paths, event -> {}), clock,
            4_000_000, 8_000_000, 100, Duration.ofSeconds(30));
        return new Installation(paths, service, rooms, lessons, curricula, images, settings);
    }

    @Test
    void childrenKeepTheirStarsThroughNewAndOldBackups() throws Exception {
        var state = new Pupil.State(Map.of("hair", "bob"), List.of("rug"), List.of("bedroom"), Map.of(), "", Map.of(), "", 0);
        var source = install("with-children");
        seed(source);
        var stored = new PupilStore(source.paths.root.toString(), json, clock, source.paths, event -> {});
        var an = stored.create("An", "lớp thứ 7", "girl", state);
        stored.gift(an.id());
        byte[] bytes = backup(source);

        var target = install("newer");
        seed(target);
        var children = new PupilStore(target.paths.root.toString(), json, clock, target.paths, event -> {});
        var bo = children.create("Bo", "", "boy", state);
        target.service.restore("teacher", preview(target, bytes).token());
        children.invalidate();
        assertThat(children.list()).extracting(Pupil::name).containsExactly("An");
        assertThat(children.get(an.id()).wallet()).isOne();
        assertThat(children.find(bo.id())).isNull();

        var old = install("before-children");
        seed(old);
        target.service.restore("teacher", preview(target, backup(old)).token());
        children.invalidate();
        assertThat(children.get(an.id()).wallet()).isOne();
    }

    @Test
    void configuredLimitsPermitStreamingArchivesAboveTheOldCapAndRejectOvercommittedDisk() throws Exception {
        long mib = 1024L * 1024;
        Path source = Files.createDirectories(temporary.resolve("large").resolve("images"));
        var image = new BufferedImage(1024, 1024, BufferedImage.TYPE_INT_RGB);
        var random = new java.util.Random(19);
        var pixels = ((java.awt.image.DataBufferInt) image.getRaster().getDataBuffer()).getData();
        for (int i = 0; i < pixels.length; i++) pixels[i] = random.nextInt(1 << 24);
        Path sample = source.resolve(UUID.randomUUID() + ".png");
        ImageIO.write(image, "png", sample.toFile());
        long total = Files.size(sample);
        while (total <= Integer.getInteger("meyu.backup.test-mib", 260) * mib) {
            Files.copy(sample, source.resolve(UUID.randomUUID() + ".png"));
            total += Files.size(sample);
        }
        Path zip = temporary.resolve("large.zip");
        var archive = new DataBackupArchive(json, 512 * mib, 2_048 * mib, 30_000);
        var sha = DataBackupService.digest("SHA-256");
        var md5 = DataBackupService.digest("MD5");
        var manifest = archive.write(source.getParent(), zip, "1.0.0", clock.instant(), () -> {}, sha, md5);
        assertThat(Files.size(zip)).isGreaterThan(256 * mib);
        System.out.printf("Validated backup test input %.2f MiB, ZIP %.2f MiB%n", total / (double) mib, Files.size(zip) / (double) mib);
        assertThat(manifest.totalUncompressedBytes()).isEqualTo(total);
        assertError("BACKUP_LIMIT", () -> new DataBackupArchive(json, 256 * mib, 2_048 * mib, 30_000)
            .extract(zip, Files.createDirectory(temporary.resolve("rejected")), () -> {}));
        var digest = DataBackupService.digest("SHA-256");
        try (var input = new java.security.DigestInputStream(Files.newInputStream(zip), digest)) {
            input.transferTo(java.io.OutputStream.nullOutputStream());
        }
        assertThat(sha.digest()).isEqualTo(digest.digest());
        Path stage = Files.createDirectory(temporary.resolve("staging"));
        assertThat(archive.extract(zip, stage, () -> {})).isEqualTo(manifest);
        assertError("BACKUP_DISK", () -> DataBackupService.requireSpace(stage, Long.MAX_VALUE));
    }

    @Test
    void exportsAndRestoresIntoEmptyAndPopulatedInstallationsWithPlayableReferences() throws Exception {
        var source = install("source");
        var lesson = seed(source);
        Files.writeString(source.paths.root.resolve(".env"), "TEACHER_ACCESS_CODE=secret");
        Files.writeString(source.paths.root.resolve("images/upload.tmp"), "temporary upload");
        Files.createDirectories(source.paths.root.resolve("derived/object-images"));
        Files.writeString(source.paths.root.resolve("derived/object-images/example.json"), "regenerable cache");
        byte[] bytes = backup(source);
        var data = source.service.status().data();
        assertThat(data.curriculumCount()).isOne();
        assertThat(data.lessonCount()).isEqualTo(2);
        assertThat(data.vocabularyCount()).isEqualTo(3);
        assertThat(data.imageCount()).isEqualTo(3);
        for (String destination : List.of("empty", "populated")) {
            var target = install(destination);
            if (destination.equals("populated")) {
                target.lessons.create(new Lesson.Draft("Remove this", "", List.of()));
                Files.writeString(target.paths.root.resolve("unrelated.txt"), "keep");
            }
            assertThat(target.settings.get().branding().name()).isEqualTo("Meyu");
            var preview = preview(target, bytes);
            assertThat(preview.compatible()).isTrue();
            assertThat(preview.data()).isEqualTo(data);
            assertError("BACKUP_TICKET", () -> target.service.restore("other-teacher", preview.token()));
            assertThat(target.lessons.list()).hasSize(destination.equals("empty") ? 0 : 1);
            assertThat(target.service.restore("teacher", preview.token()).data()).isEqualTo(data);
            assertError("BACKUP_TICKET", () -> target.service.restore("teacher", preview.token()));
            assertThat(target.lessons.get(lesson.id())).isEqualTo(lesson);
            assertThat(target.lessons.list()).hasSize(1);
            var book = target.curricula.get("DEMO");
            assertThat(book.rows("Vocabulary").getFirst().get("image_key")).isEqualTo("pen");
            assertThat(target.curricula.picture("pen", target.curricula.uploadedImageIds())).isEqualTo(lesson.draft().cards().getFirst().picture());
            assertThat(target.settings.get().branding().name()).isEqualTo("Meyu Demo");
            assertThat(Files.exists(target.settings.publicLogo())).isTrue();
            var inventory = new DataBackupArchive(json, 4_000_000, 8_000_000, 100);
            for (String path : inventory.inventory(source.paths.root, () -> {}))
                assertThat(Files.mismatch(source.paths.root.resolve(path), target.paths.root.resolve(path))).isEqualTo(-1);
            assertThat(target.paths.root.resolve(".env")).doesNotExist();
            assertThat(target.paths.root.resolve("images/upload.tmp")).doesNotExist();
            assertThat(target.paths.root.resolve("derived")).doesNotExist();
            if (destination.equals("populated")) assertThat(target.paths.root.resolve("unrelated.txt")).hasContent("keep");
            var deck = new LessonDecks(target.images).build(lesson.draft(), GameDeck.Mode.PICTURE_WORD, 2);
            var lobby = (RoomView.Teacher) target.rooms.create("teacher", deck);
            target.rooms.join(lobby.room().code(), "child", "rabbit", "An");
            var started = (RoomView.Teacher) target.rooms.command(lobby.room().code(), "teacher", RoomService.Command.START, null, null);
            assertThat(started.round().options()).hasSize(2);
        }
    }

    @Test
    void restoreKeepsCurrentSettingsThatTheBackupNeverRecorded() throws Exception {
        var festive = new WebsiteSettings.Look(WebsiteSettings.Theme.CHRISTMAS, WebsiteSettings.Palette.CHRISTMAS, true);
        var quiet = new WebsiteSettings.Sound(false, false, WebsiteSettings.RewardMotion.LIGHT);
        for (String kind : List.of("absent", "old", "complete")) {
            var source = install("settings-source-" + kind);
            source.lessons.create(new Lesson.Draft("Restored", "", List.of()));
            if (kind.equals("old")) Files.writeString(source.paths.root.resolve("website-settings.json"),
                "{\"branding\":{\"name\":\"Old name\",\"welcome\":\"Hi\",\"palette\":\"SKY\"}}");
            if (kind.equals("complete")) source.settings.saveLook(new WebsiteSettings.Look(
                WebsiteSettings.Theme.TET, WebsiteSettings.Palette.TET, false));
            var target = install("settings-target-" + kind);
            var logo = target.settings.uploadLogo(png(0xff00ffff));
            target.settings.saveIdentity(new WebsiteSettings.Identity("Current", "Hello", logo));
            target.settings.saveLook(festive);
            target.settings.saveSound(quiet);
            var preview = preview(target, backup(source));
            assertThat(preview.warnings()).hasSize(kind.equals("complete") ? 0 : 1);
            var restored = target.service.restore("teacher", preview.token()).settings();

            assertThat(target.lessons.list()).extracting(Lesson.Summary::name).containsExactly("Restored");
            assertThat(restored.theme()).isEqualTo(kind.equals("complete") ? WebsiteSettings.Theme.TET : WebsiteSettings.Theme.CHRISTMAS);
            assertThat(restored.sound()).isEqualTo(kind.equals("complete") ? WebsiteSettings.Sound.defaults() : quiet);
            assertThat(restored.branding().name()).isEqualTo(switch (kind) {
                case "absent" -> "Current";
                case "old" -> "Old name";
                default -> "Meyu";
            });
            assertThat(install("settings-target-" + kind).settings.get()).isEqualTo(restored);
            if (kind.equals("absent")) assertThat(target.settings.publicLogo()).exists();
            assertThat(backup(target)).isNotEmpty();
        }
    }

    @Test
    void failedPostInstallVerificationRollsBackAndInterruptedInstallCanBeRecoveredManually() throws Exception {
        var source = install("source");
        var restored = seed(source);
        var target = install("target");
        String generation = target.paths.generation();
        var original = target.lessons.create(new Lesson.Draft("Original", "", List.of()));
        var preview = preview(target, backup(source));
        try (var work = Files.list(target.paths.work)) {
            Path staged = work.filter(path -> path.getFileName().toString().startsWith("preview-")).findFirst().orElseThrow();
            Files.writeString(staged.resolve("data/lessons/" + restored.id() + ".json"), "{}");
        }
        assertError("BACKUP_ROLLED_BACK", () -> target.service.restore("teacher", preview.token()));
        assertThat(target.lessons.get(original.id())).isEqualTo(original);
        assertThat(target.paths.generation()).isNotEqualTo(generation);
        assertThat(target.paths.recoveryRequired()).isFalse();

        var old = Files.createDirectories(target.paths.transaction.resolve("old"));
        Files.move(target.paths.root.resolve("lessons"), old.resolve("lessons"));
        Files.createFile(target.paths.transaction.resolve("installing"));
        target.lessons.create(new Lesson.Draft("Interrupted replacement", "", List.of()));
        var restarted = install("target");
        assertThat(restarted.paths.generation()).isNotEqualTo(target.paths.generation());
        assertThat(restarted.service.status().recoveryRequired()).isTrue();
        assertError("BACKUP_RECOVERY_REQUIRED", () -> restarted.service.prepareDownload("teacher"));
        assertThat(restarted.service.recover().restored()).isFalse();
        assertThat(restarted.lessons.list()).extracting(Lesson.Summary::id).containsExactly(original.id());
        assertThat(restarted.paths.recoveryRequired()).isFalse();
    }

    @Test
    void restoreRejectsStaleLessonAndCurriculumEditorsEvenAtTheSameRevision() throws Exception {
        var target = install("editors");
        var lesson = seed(target);
        var book = target.curricula.get("demo");
        var teachers = new TeacherSessions("access", false, "127.0.0.1", "none", clock);
        var mvc = MockMvcBuilders.standaloneSetup(
            new LessonController(teachers, target.lessons, target.images, new LessonDecks(target.images), target.rooms, target.settings, null),
            new CurriculumController(teachers, target.curricula, null, target.rooms, target.settings))
            .setControllerAdvice(new ApiErrors()).addFilters(target.paths).build();
        var session = new MockHttpSession();
        var login = new MockHttpServletRequest();
        login.setSession(session);
        teachers.unlock(login, "access");
        String header = DataMaintenance.GENERATION_HEADER;
        String lessonPath = "/api/lessons/" + lesson.id();
        String stale = mvc.perform(get(lessonPath).session(session)).andExpect(status().isOk()).andReturn()
            .getResponse().getHeader(header);
        var preview = preview(target, backup(target));
        var written = target.service.restore("teacher", preview.token());
        assertThat(written.generation()).isNotEqualTo(stale);
        var edited = new Lesson.Draft(lesson.draft().name(), "Latest note", lesson.draft().cards());
        byte[] update = json.writeValueAsBytes(new LessonController.UpdateRequest(edited, lesson.revision()));
        byte[] curriculum = json.writeValueAsBytes(book);
        for (String path : List.of(lessonPath, "/api/curricula")) {
            byte[] body = path.equals(lessonPath) ? update : curriculum;
            mvc.perform(post(path).session(session).header("Origin", "http://localhost").header(header, stale)
                .contentType("application/json").content(body)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STORAGE_GENERATION_CONFLICT"));
            mvc.perform(post(path).session(session).header("Origin", "http://localhost")
                .contentType("application/json").content(body)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STORAGE_GENERATION_CONFLICT"));
        }
        assertThat(target.lessons.get(lesson.id())).isEqualTo(lesson);
        assertThat(target.curricula.get("demo")).isEqualTo(book);
        mvc.perform(post(lessonPath).session(session).header("Origin", "http://localhost").header(header, written.generation())
            .contentType("application/json").content(update)).andExpect(status().isOk());
        mvc.perform(post("/api/curricula").session(session).header("Origin", "http://localhost").header(header, written.generation())
            .contentType("application/json").content(curriculum)).andExpect(status().isOk());
        assertThat(target.lessons.get(lesson.id()).draft().note()).isEqualTo("Latest note");
        assertError("BACKUP_TICKET", () -> target.service.restore("teacher", preview.token()));
    }

    @Test
    void rejectsStagedReferencesWhichOnlyWorkAfterNormalization() throws Exception {
        var target = install("raw-refs");
        var lesson = seed(target);
        var zipEntries = new LinkedHashMap<String, byte[]>();
        try (var zip = new ZipInputStream(new ByteArrayInputStream(backup(target)))) {
            for (ZipEntry entry; (entry = zip.getNextEntry()) != null;)
                zipEntries.put(entry.getName(), zip.readAllBytes());
        }
        var manifest = json.readValue(zipEntries.get("manifest.json"), DataBackupArchive.Manifest.class);
        String path = "curricula/book-demo.json";
        String source = new String(zipEntries.get("data/" + path), StandardCharsets.UTF_8);
        assertThat(source).contains("\"image_key\":\"pen\"");
        byte[] raw = source.replace("\"image_key\":\"pen\"", "\"image_key\":\" pen \"").getBytes(StandardCharsets.UTF_8);
        zipEntries.put("data/" + path, raw);
        String sha = java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(raw));
        var entries = manifest.files().stream().map(entry -> entry.path().equals(path) ? new DataBackupArchive.Entry(path, raw.length, sha) : entry).toList();
        var rewritten = new DataBackupArchive.Manifest(manifest.formatVersion(), manifest.applicationName(), manifest.applicationVersion(),
            manifest.createdAt(), manifest.curriculumCount(), manifest.lessonCount(), manifest.vocabularyCount(), manifest.imageCount(),
            entries.size(), entries.stream().mapToLong(DataBackupArchive.Entry::size).sum(), entries);
        zipEntries.put("manifest.json", json.writeValueAsBytes(rewritten));
        byte[] malformed = zip(zipEntries);
        assertError("BACKUP_INVALID", () -> preview(target, malformed));
        assertThat(target.lessons.get(lesson.id())).isEqualTo(lesson);
        assertThat(target.curricula.get("demo").rows("Vocabulary").getFirst().get("image_key")).isEqualTo("pen");
    }

    @Test
    void findPreviewHoldsTheStorageReadLockAgainstRestore() throws Exception {
        var source = install("preview-source");
        seed(source);
        var target = install("preview-target");
        var ticket = preview(target, backup(source));
        var entered = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        try (var worker = Executors.newSingleThreadExecutor()) {
            var request = new MockHttpServletRequest("POST", "/api/scene-templates/find-preview");
            var preview = worker.submit(() -> {
                target.paths.doFilter(request, new MockHttpServletResponse(), (req, res) -> {
                    entered.countDown();
                    try {
                        assertThat(release.await(5, TimeUnit.SECONDS)).isTrue();
                    } catch (InterruptedException failure) {
                        Thread.currentThread().interrupt();
                        throw new java.io.IOException(failure);
                    }
                });
                return null;
            });
            try {
                assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();
                assertError("BACKUP_BUSY", () -> target.service.restore("teacher", ticket.token()));
            } finally { release.countDown(); }
            preview.get(5, TimeUnit.SECONDS);
        }
        assertThat(target.service.restore("teacher", ticket.token()).data().curriculumCount()).isOne();
    }

    @Test
    void preparedZipIsIndependentOfLaterWritesAndRecoveryInvalidatesOldRestoreTickets() throws Exception {
        var source = install("snapshot");
        var saved = seed(source);
        var prepared = source.service.prepareDownload("teacher");
        var edited = new Lesson.Draft(saved.draft().name(), "After snapshot", saved.draft().cards());
        var write = source.paths.lock.readLock();
        assertThat(write.tryLock()).isTrue();
        try { source.lessons.update(saved.id(), saved.revision(), edited); }
        finally { write.unlock(); }
        var bytes = new ByteArrayOutputStream();
        source.service.download("teacher", prepared.token(), (name, size) -> bytes);
        var target = install("recovered");
        var ticket = preview(target, bytes.toByteArray());
        Files.createDirectory(target.paths.transaction);
        assertThat(target.service.recover().restored()).isFalse();
        assertError("STORAGE_GENERATION_CONFLICT", () -> target.service.restore("teacher", ticket.token()));
        assertThat(target.lessons.list()).isEmpty();
        var fresh = preview(target, bytes.toByteArray());
        target.service.restore("teacher", fresh.token());
        assertThat(target.lessons.get(saved.id())).isEqualTo(saved);
    }

    @Test
    void deletingOneLessonNeverRemovesAFileSharedByItsCopy() throws Exception {
        var target = install("shared-lesson");
        var saved = seed(target);
        var duplicate = target.lessons.duplicate(saved.id());
        var picture = duplicate.draft().cards().getFirst().picture();
        var changed = new Lesson.Draft(saved.draft().name(), "New revision", saved.draft().cards());
        var updated = target.lessons.update(saved.id(), saved.revision(), changed);
        assertError("LESSON_CHANGED", () -> target.lessons.delete(saved.id(), saved.revision()));
        assertThat(target.lessons.get(saved.id())).isEqualTo(updated);
        target.lessons.delete(saved.id(), updated.revision());
        assertThat(target.images.get(UUID.fromString(picture.value()))).exists();
        assertThat(target.lessons.get(duplicate.id())).isEqualTo(duplicate);
    }

    @Test
    void concurrentSaveAndDeleteCannotBothUseTheSameLessonRevision() throws Exception {
        var target = install("lesson-race");
        var lesson = target.lessons.create(new Lesson.Draft("Lesson", "", List.of()));
        var start = new CountDownLatch(1);
        try (var workers = Executors.newFixedThreadPool(2)) {
            var save = workers.submit(() -> {
                assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
                try {
                    target.lessons.update(lesson.id(), lesson.revision(), new Lesson.Draft("Edited", "", List.of()));
                    return "SAVED";
                } catch (RoomError error) { return error.code; }
            });
            var delete = workers.submit(() -> {
                assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
                try {
                    target.lessons.delete(lesson.id(), lesson.revision());
                    return "DELETED";
                } catch (RoomError error) { return error.code; }
            });
            start.countDown();
            String saving = save.get(5, TimeUnit.SECONDS);
            String deleting = delete.get(5, TimeUnit.SECONDS);
            if (saving.equals("SAVED")) {
                assertThat(deleting).isEqualTo("LESSON_CHANGED");
                assertThat(target.lessons.get(lesson.id()).draft().name()).isEqualTo("Edited");
            } else {
                assertThat(saving).isEqualTo("LESSON_NOT_FOUND");
                assertThat(deleting).isEqualTo("DELETED");
                assertThat(target.lessons.list()).isEmpty();
            }
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"data/../website-settings.json", "/etc/passwd", "C:/Windows/file", "data\\lessons\\file.json",
        "data/images/../website-settings.json"})
    void rejectsNonPortableAndEscapingPaths(String path) throws Exception {
        var target = install("target");
        assertError("BACKUP_INVALID", () -> preview(target, zip(Map.of(path, new byte[] {1}))));
        assertThat(target.paths.root.resolve("website-settings.json")).doesNotExist();
    }

    @Test
    void rejectsChecksumVersionZipBombSymlinkAndMissingImage() throws Exception {
        var target = install("target");
        byte[] wrong = "{}".getBytes(StandardCharsets.UTF_8);
        var entry = new DataBackupArchive.Entry("website-settings.json", wrong.length, "0".repeat(64));
        assertError("BACKUP_VERSION", () -> preview(target, zip(Map.of("manifest.json", manifest(99, List.of(), 0)))));
        assertError("BACKUP_CHECKSUM", () -> preview(target, zip(Map.of("data/website-settings.json", wrong,
            "manifest.json", manifest(1, List.of(entry), wrong.length)))));
        byte[] big = new byte[8_000_001];
        byte[] bomb = zip(Map.of("data/website-settings.json", big,
            "manifest.json", manifest(1, List.of(new DataBackupArchive.Entry("website-settings.json", big.length, "0".repeat(64))), big.length)));
        assertError("BACKUP_LIMIT", () -> preview(target, bomb));
        byte[] symlink = zip(Map.of("manifest.json", manifest(1, List.of(), 0)));
        int central = -1;
        for (int i = 0; i + 4 < symlink.length; i++) {
            if (symlink[i] == 0x50 && symlink[i + 1] == 0x4b && symlink[i + 2] == 1 && symlink[i + 3] == 2) {
                central = i;
                break;
            }
        }
        assertThat(central).isNotNegative();
        symlink[central + 5] = 3;
        symlink[central + 41] = (byte) 0xa0;
        assertError("BACKUP_INVALID", () -> preview(target, symlink));
        var broken = new Lesson(UUID.randomUUID(), new Lesson.Draft("Broken", "", List.of(new Lesson.Card("word", "",
            new Lesson.Picture(Lesson.PictureKind.UPLOAD, UUID.randomUUID().toString()), ""))), clock.instant(), 1L);
        assertThatThrownBy(() -> target.lessons.create(broken.draft())).isInstanceOf(Lesson.Invalid.class);
        Files.createDirectories(target.paths.root.resolve("lessons"));
        Files.write(target.paths.root.resolve("lessons/" + broken.id() + ".json"), json.writeValueAsBytes(broken));
        assertError("BACKUP_INVALID", () -> target.service.prepareDownload("teacher"));
        assertThat(target.lessons.list()).hasSize(1);
    }

    @Test
    void activeClassAndConcurrentStorageOperationsBlockRestoreWithoutConsumingTheTicket() throws Exception {
        var source = install("source");
        seed(source);
        var target = install("target");
        var preview = preview(target, backup(source));
        var lobby = (RoomView.Teacher) target.rooms.create("teacher", GameDeck.prepare(GameDeck.Mode.FARM, null));
        assertError("BACKUP_ACTIVE_WORK", () -> target.service.restore("teacher", preview.token()));
        target.rooms.command(lobby.room().code(), "teacher", RoomService.Command.CLOSE, null, null);
        var download = target.service.prepareDownload("teacher");
        var started = new CountDownLatch(1);
        var proceed = new CountDownLatch(1);
        try (var threads = Executors.newSingleThreadExecutor()) {
            var result = threads.submit(() -> target.service.download("teacher", download.token(), (name, length) -> {
                started.countDown();
                try {
                    if (!proceed.await(10, TimeUnit.SECONDS)) throw new java.io.IOException("Timed out");
                } catch (InterruptedException failure) {
                    Thread.currentThread().interrupt();
                    throw new java.io.IOException(failure);
                }
                return java.io.OutputStream.nullOutputStream();
            }));
            try {
                assertThat(started.await(10, TimeUnit.SECONDS)).isTrue();
                assertError("BACKUP_BUSY", () -> target.service.restore("teacher", preview.token()));
            } finally {
                proceed.countDown();
            }
            result.get(10, TimeUnit.SECONDS);
        }
        assertThat(target.service.restore("teacher", preview.token()).data().curriculumCount()).isOne();
    }

    @Test
    void httpRequiresTeacherAndSameOriginForMutations() throws Exception {
        var target = install("target");
        var teachers = new TeacherSessions("access", false, "127.0.0.1", "none", clock);
        var mvc = MockMvcBuilders.standaloneSetup(new DataBackupController(target.service, teachers))
            .setControllerAdvice(new ApiErrors()).addFilters(target.paths).build();
        var teacher = new MockHttpSession();
        var login = new MockHttpServletRequest();
        login.setSession(teacher);
        teachers.unlock(login, "access");
        var child = new MockHttpSession();
        var join = new MockHttpServletRequest();
        join.setSession(child);
        teachers.join(join, ignored -> null);
        mvc.perform(get(BASE + "/status")).andExpect(status().isForbidden());
        mvc.perform(get(BASE + "/download").session(child).param("ticket", UUID.randomUUID().toString())).andExpect(status().isForbidden());
        mvc.perform(post(BASE + "/preview").session(child).header("Origin", "http://localhost").contentType("application/zip")
            .content(new byte[] {1})).andExpect(status().isForbidden());
        mvc.perform(post(BASE + "/prepare-download").session(teacher).header("Origin", "https://elsewhere.invalid"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("ORIGIN_DENIED"));
        var download = mvc.perform(post(BASE + "/prepare-download").session(teacher).header("Origin", "http://localhost"))
            .andExpect(status().isOk()).andReturn();
        var ticket = json.readTree(download.getResponse().getContentAsByteArray()).get("token").asText();
        mvc.perform(get(BASE + "/download").session(teacher).param("ticket", ticket)).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store")).andExpect(content().contentType("application/zip"))
            .andExpect(header().exists("Content-Disposition"));
    }

    private Lesson seed(Installation target) throws Exception {
        var pen = target.curricula.upload("pen", "Pen", "", png(0xff222222));
        var bookImage = target.images.upload(png(0xff00ff00));
        var logo = target.settings.uploadLogo(png(0xffff0000));
        target.settings.saveIdentity(new WebsiteSettings.Identity("Meyu Demo", "Welcome", logo));
        target.curricula.save(new Curriculum.Book(0, row(Map.of("curriculum_code", "DEMO", "title", "Demo")),
            Map.of("Units", List.of(row(Map.of("unit_code", "U1", "title", "Unit", "unit_type", "STANDARD", "sort_order", "1"))),
                "Lessons", List.of(row(Map.of("lesson_code", "L1", "unit_code", "U1", "title", "Lesson", "lesson_type", "WORDS", "sort_order", "1"))),
                "Vocabulary", List.of(new Curriculum.Row(Map.of("vocabulary_code", "V1", "word", "pen", "image_key", "pen"), List.of("L1"))))));
        var saved = target.lessons.create(new Lesson.Draft("Reading", "", List.of(
            new Lesson.Card("pen", "bút", new Lesson.Picture(Lesson.PictureKind.UPLOAD, pen.id().toString()), ""),
            new Lesson.Card("book", "sách", bookImage, ""))));
        return target.lessons.update(saved.id(), saved.revision(), saved.draft());
    }

    private static Curriculum.Row row(Map<String, String> fields) { return new Curriculum.Row(fields, List.of()); }

    private static MockMultipartFile png(int color) throws Exception {
        var image = new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB);
        image.setRGB(1, 1, color);
        var bytes = new ByteArrayOutputStream();
        assertThat(ImageIO.write(image, "png", bytes)).isTrue();
        return new MockMultipartFile("image", "test.png", "image/png", bytes.toByteArray());
    }

    private static byte[] backup(Installation source) {
        var bytes = new ByteArrayOutputStream();
        var ticket = source.service.prepareDownload("teacher");
        source.service.download("teacher", ticket.token(), (name, length) -> bytes);
        return bytes.toByteArray();
    }

    private static DataBackupService.Preview preview(Installation target, byte[] bytes) {
        return target.service.preview("teacher", "Meyu-Backup.zip", new ByteArrayInputStream(bytes), bytes.length);
    }

    private byte[] manifest(int version, List<DataBackupArchive.Entry> entries, long total) {
        return json.writeValueAsBytes(new DataBackupArchive.Manifest(version, "Meyu", "1.0.0", Instant.now(),
            0, 0, 0, 0, entries.size(), total, entries));
    }

    private static byte[] zip(Map<String, byte[]> entries) throws Exception {
        var bytes = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(bytes)) {
            for (var entry : new LinkedHashMap<>(entries).entrySet()) {
                zip.putNextEntry(new ZipEntry(entry.getKey()));
                zip.write(entry.getValue());
                zip.closeEntry();
            }
        }
        return bytes.toByteArray();
    }

    private static void assertError(String code, org.assertj.core.api.ThrowableAssert.ThrowingCallable work) {
        assertThatThrownBy(work).isInstanceOfSatisfying(RoomError.class, error -> assertThat(error.code).isEqualTo(code));
    }
}
