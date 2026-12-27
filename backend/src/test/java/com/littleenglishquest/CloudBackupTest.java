package com.littleenglishquest;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class CloudBackupTest {
    @TempDir Path root;
    private final JsonMapper json = JsonMapper.builder().build();
    private final Clock clock = Clock.systemUTC();
    private static final String API = "/api/admin/backup/cloud";

    private record Setup(DataMaintenance maintenance, DataBackupService backups, LessonStore lessons, RoomService rooms) {}

    private Setup setup() {
        return setup(root, false);
    }

    private Setup setup(Path directory, boolean recovery) {
        var storage = directory.toString();
        var maintenance = new DataMaintenance(storage, recovery);
        var images = new LessonImages(storage);
        var lessons = new LessonStore(storage, json, clock);
        var curricula = new CurriculumStore(storage, json, images, lessons);
        var imports = new CurriculumPdfImports(curricula, clock, maintenance);
        var rooms = new RoomService(clock, Duration.ofHours(1), Duration.ZERO, event -> {});
        var backups = new DataBackupService(maintenance, json, rooms, imports, new WebsiteSettingsStore(storage, json), images,
            new PupilStore(storage, json, clock, maintenance, event -> {}), clock, 4_000_000, 8_000_000, 100, Duration.ofSeconds(30));
        return new Setup(maintenance, backups, lessons, rooms);
    }

    private DeploymentBackup deployment(Setup setup, CloudBackupService cloud, GoogleDriveBackupClient drive,
                                        String commit, boolean recovery) {
        var environment = new MockEnvironment().withProperty("RENDER", "true");
        environment.setActiveProfiles("production");
        return new DeploymentBackup(setup.maintenance(), setup.backups(), cloud, drive, true, recovery, commit, environment);
    }

    private DeploymentBackup withShutdown(Setup setup, CloudBackupService cloud, GoogleDriveBackupClient drive,
                                          String commit, String service) {
        var environment = new MockEnvironment().withProperty("RENDER", "true")
            .withProperty("RENDER_SERVICE_ID", service).withProperty("QUEST_SHUTDOWN_BACKUP_ENABLED", "true");
        environment.setActiveProfiles("production");
        return new DeploymentBackup(setup.maintenance(), setup.backups(), cloud, drive, true, true, commit, environment);
    }

    private CloudBackupService cloud(Setup setup, GoogleDriveBackupClient drive) {
        return new CloudBackupService(true, setup.backups(), setup.maintenance(), drive, clock);
    }

    private static java.util.concurrent.CompletableFuture<Void> stop(ShutdownBackupLifecycle lifecycle) {
        var done = new java.util.concurrent.CompletableFuture<Void>();
        lifecycle.stop(() -> done.complete(null));
        return done;
    }

    @Test
    void springStopsShutdownBackupOnceBeforeDestroyAndRecyclesOnlySameServiceArchives() throws Exception {
        try (var remote = new Drive()) {
            String commit = "1".repeat(40), service = "srv-mock";
            var drive = remote.client(clock, "refresh", "folder");
            var setup = setup(root.resolve("original"), true);
            setup.lessons().create(new Lesson.Draft("Last edits", "", List.of()));
            remote.addBackup("manual");
            for (int index = 0; index < 3; index++) {
                var cloud = cloud(setup, drive);
                var deployment = withShutdown(setup, cloud, drive, commit, service);
                deployment.run(null);
                assertThat(setup.maintenance().startupReady()).isTrue();
                var shutdown = new ShutdownBackupLifecycle(setup.maintenance(), deployment, cloud, 10);
                var destroyed = new java.util.concurrent.atomic.AtomicBoolean();
                int previousUploads = remote.inits.get();
                try (var context = new org.springframework.context.support.GenericApplicationContext()) {
                    context.registerBean(ShutdownBackupLifecycle.class, () -> shutdown);
                    context.registerBean("backupDependency", AutoCloseable.class, () -> () -> {
                        var files = drive.shutdownHistory("system", service);
                        assertThat(files).anyMatch(archive -> archive.owner().equals(deployment.shutdownIdentity().owner()));
                        destroyed.set(true);
                    }, definition -> ((org.springframework.beans.factory.support.AbstractBeanDefinition) definition)
                        .setDestroyMethodName("close"));
                    context.refresh();
                }
                assertThat(destroyed).isTrue();
                stop(shutdown).get(1, TimeUnit.SECONDS);
                assertThat(remote.inits.get()).isEqualTo(previousUploads + 1);
                var snapshot = drive.shutdownHistory("system", service).getFirst();
                assertThat(snapshot.backupId()).isNotBlank();
                assertThat(snapshot.commit()).isEqualTo(commit);
                assertThat(drive.history("folder")).extracting(GoogleDriveBackupClient.Backup::id).containsExactly("manual");
                assertThatThrownBy(() -> drive.deleteBackup("folder", snapshot.fileId(), GoogleDriveBackupClient.DeleteMode.PERMANENT))
                    .hasMessage("CLOUD_BACKUP_DELETE_TARGET");
                var restarted = setup(root.resolve("restored-" + index), true);
                var nextCloud = cloud(restarted, drive);
                var next = withShutdown(restarted, nextCloud, drive, commit, service);
                next.run(null);
                assertThat(next.recovery().state()).isEqualTo("SHUTDOWN_RESTORED");
                assertThat(next.recovery().fileId()).isEqualTo(snapshot.fileId());
                assertThat(restarted.lessons().list()).extracting(Lesson.Summary::name).containsExactly("Last edits");
                assertThat(drive.shutdownHistory("system", service)).hasSize(Math.min(index + 1, 2));
                next.shutdown();
                nextCloud.shutdown();
                deployment.shutdown();
                cloud.shutdown();
                setup = restarted;
            }
            assertThat(remote.systemFolders.get()).isOne();
            assertThat(remote.deletes).hasSize(1).doesNotContain("manual");
            var empty = setup(root.resolve("empty-other"), true);
            var otherCloud = cloud(empty, drive);
            var rejected = withShutdown(empty, otherCloud, drive, commit, "srv-other");
            rejected.run(null);
            assertThat(empty.maintenance().startupReady()).isFalse();
            assertThat(empty.lessons().list()).isEmpty();
            rejected.shutdown();
            otherCloud.shutdown();

            // The last instance stopped without publishing a copy, so the previous shutdown copy is used.
            var newest = drive.shutdownHistory("system", service).getFirst();
            var killed = setup(root.resolve("killed"), true);
            var killedCloud = cloud(killed, drive);
            var older = withShutdown(killed, killedCloud, drive, commit, service);
            older.run(null);
            assertThat(older.recovery().state()).isEqualTo("OLDER_BACKUP_RESTORED");
            assertThat(older.recovery().fileId()).isEqualTo(newest.fileId());
            assertThat(killed.maintenance().startupReady()).isTrue();
            assertThat(killedCloud.status().restoredFrom()).isEqualTo(newest.snapshotAt());
            assertThat(killed.lessons().list()).extracting(Lesson.Summary::name).containsExactly("Last edits");
            assertThat(older.shutdownIdentity()).isNotNull();
            assertThat(remote.deletes).hasSize(1);
            older.shutdown();
            killedCloud.shutdown();
        }
    }

    @Test
    void lostShutdownCopyFallsBackToTheNewestIntactManualBackup() throws Exception {
        try (var remote = new Drive()) {
            String commit = "1".repeat(40), service = "srv-mock";
            var drive = remote.client(clock, "refresh", "folder");
            var first = setup(root.resolve("manual-source"), true);
            first.lessons().create(new Lesson.Draft("Saved by hand", "", List.of()));
            var cloud = cloud(first, drive);
            var source = withShutdown(first, cloud, drive, commit, service);
            source.run(null);
            cloud.start(first.maintenance().generation());
            assertThat(completed(cloud).state()).isEqualTo(CloudBackupService.State.SUCCESS);
            stop(new ShutdownBackupLifecycle(first.maintenance(), source, cloud, 10)).get(11, TimeUnit.SECONDS);
            var broken = drive.shutdownHistory("system", service).getFirst();
            byte[] bytes = remote.archiveData.get(broken.fileId()).clone();
            bytes[bytes.length - 1] ^= 1;
            remote.archiveData.put(broken.fileId(), bytes);

            var next = setup(root.resolve("manual-target"), true);
            var nextCloud = cloud(next, drive);
            var restored = withShutdown(next, nextCloud, drive, commit, service);
            restored.run(null);
            assertThat(restored.recovery().state()).isEqualTo("OLDER_BACKUP_RESTORED");
            assertThat(restored.recovery().fileId()).isEqualTo(drive.history("folder").getFirst().id());
            assertThat(next.maintenance().startupReady()).isTrue();
            assertThat(next.lessons().list()).extracting(Lesson.Summary::name).containsExactly("Saved by hand");
            assertThat(remote.deletes).isEmpty();
            restored.shutdown();
            nextCloud.shutdown();
            source.shutdown();
            cloud.shutdown();
        }
    }

    @Test
    void shutdownTimeoutAndFailedUploadKeepEarlierRecoveryCopy() throws Exception {
        try (var remote = new Drive()) {
            var drive = remote.client(clock, "refresh", "folder");
            String commit = "1".repeat(40), service = "srv-mock";
            var first = setup(root.resolve("first"), true);
            first.lessons().create(new Lesson.Draft("Earlier snapshot", "", List.of()));
            var cloud = cloud(first, drive);
            var old = withShutdown(first, cloud, drive, commit, service);
            old.run(null);
            stop(new ShutdownBackupLifecycle(first.maintenance(), old, cloud, 10)).get(11, TimeUnit.SECONDS);
            var previous = drive.shutdownHistory("system", service).getFirst();
            for (String failure : List.of("quota", "stalled")) {
                var fresh = setup(root.resolve(failure), true);
                fresh.lessons().create(new Lesson.Draft("Never published", "", List.of()));
                var nextCloud = cloud(fresh, drive);
                var next = withShutdown(fresh, nextCloud, drive, commit, service);
                next.run(null);
                remote.error = failure.equals("quota") ? "quota" : "";
                remote.pauseUpload = failure.equals("stalled");
                long began = System.nanoTime();
                stop(new ShutdownBackupLifecycle(fresh.maintenance(), next, nextCloud, 1)).get(3, TimeUnit.SECONDS);
                assertThat(Duration.ofNanos(System.nanoTime() - began)).isLessThan(Duration.ofSeconds(3));
                if (remote.pauseUpload) remote.resumeUpload.countDown();
                remote.pauseUpload = false;
                assertThat(drive.shutdownHistory("system", service)).containsExactly(previous);
                assertThat(remote.deletes).isEmpty();
                next.shutdown();
                nextCloud.shutdown();
            }
            old.shutdown();
            cloud.shutdown();
        }
    }

    @Test
    void shutdownSkipsPendingRestoreAndInvalidStartupAndRejectsCorruptedShutdownZip() throws Exception {
        try (var remote = new Drive()) {
            String commit = "1".repeat(40), service = "srv-mock";
            var drive = remote.client(clock, "refresh", "folder");
            var initial = setup(root.resolve("initial"), true);
            initial.lessons().create(new Lesson.Draft("Safe local data", "", List.of()));
            var cloud = cloud(initial, drive);
            var deployment = withShutdown(initial, cloud, drive, commit, service);
            deployment.run(null);
            var ticket = initial.backups().prepareDownload("teacher");
            var zip = new ByteArrayOutputStream();
            initial.backups().download("teacher", ticket.token(), (filename, bytes) -> zip);
            initial.backups().preview("teacher", "review.zip", new ByteArrayInputStream(zip.toByteArray()), zip.size());
            stop(new ShutdownBackupLifecycle(initial.maintenance(), deployment, cloud, 10)).get(11, TimeUnit.SECONDS);
            assertThat(remote.inits.get()).isZero();
            deployment.shutdown();
            cloud.shutdown();

            var healthy = setup(root.resolve("healthy"), true);
            healthy.lessons().create(new Lesson.Draft("Can be backed up", "", List.of()));
            var fresh = cloud(healthy, drive);
            var source = withShutdown(healthy, fresh, drive, commit, service);
            source.run(null);
            stop(new ShutdownBackupLifecycle(healthy.maintenance(), source, fresh, 10)).get(11, TimeUnit.SECONDS);
            var published = drive.shutdownHistory("system", service).getFirst();
            byte[] bad = remote.archiveData.get(published.fileId()).clone();
            bad[bad.length - 1] ^= 1;
            remote.archiveData.put(published.fileId(), bad);
            var target = setup(root.resolve("corrupted-shutdown"), true);
            var targetCloud = cloud(target, drive);
            var rejected = withShutdown(target, targetCloud, drive, commit, service);
            rejected.run(null);
            assertThat(rejected.recovery().state()).isEqualTo("FAILED");
            assertThat(target.maintenance().startupReady()).isFalse();
            assertThat(target.lessons().list()).isEmpty();
            stop(new ShutdownBackupLifecycle(target.maintenance(), rejected, targetCloud, 10)).get(1, TimeUnit.SECONDS);
            assertThat(remote.inits.get()).isOne();

            var local = setup(root.resolve("local"), false);
            local.lessons().create(new Lesson.Draft("Development", "", List.of()));
            var localCloud = cloud(local, drive);
            var localDeploy = new DeploymentBackup(local.maintenance(), local.backups(), localCloud, drive, true, false, commit,
                new MockEnvironment().withProperty("QUEST_SHUTDOWN_BACKUP_ENABLED", "true").withProperty("RENDER_SERVICE_ID", service));
            localDeploy.run(null);
            stop(new ShutdownBackupLifecycle(local.maintenance(), localDeploy, localCloud, 10)).get(1, TimeUnit.SECONDS);
            assertThat(remote.inits.get()).isOne();
            localDeploy.shutdown();
            localCloud.shutdown();
            rejected.shutdown();
            targetCloud.shutdown();
            source.shutdown();
            fresh.shutdown();
        }
    }

    @Test
    void controlledDeploymentNeverUsesShutdownFallbackOrLetsOldInstancePublish() throws Exception {
        try (var remote = new Drive()) {
            String from = "1".repeat(40), target = "2".repeat(40), service = "srv-mock";
            var drive = remote.client(clock, "refresh", "folder");
            var old = setup(root.resolve("handoff-old"), true);
            old.lessons().create(new Lesson.Draft("Pre-deploy state", "", List.of()));
            var cloud = cloud(old, drive);
            var deployment = withShutdown(old, cloud, drive, from, service);
            deployment.run(null);
            deployment.prepare(target);
            var preDeploy = deploymentFinished(deployment, target);
            assertThat(preDeploy.state()).isEqualTo("VERIFIED");
            stop(new ShutdownBackupLifecycle(old.maintenance(), deployment, cloud, 10)).get(1, TimeUnit.SECONDS);
            assertThat(drive.shutdownHistory("system", service)).isEmpty();

            var first = setup(root.resolve("handoff-new"), true);
            var firstCloud = cloud(first, drive);
            var firstBoot = withShutdown(first, firstCloud, drive, target, service);
            firstBoot.run(null);
            assertThat(firstBoot.recovery().fileId()).isEqualTo(preDeploy.fileId());
            var lesson = first.lessons().list().getFirst();
            first.lessons().update(lesson.id(), lesson.revision(), new Lesson.Draft("Edits after deploy", "", List.of()));
            stop(new ShutdownBackupLifecycle(first.maintenance(), firstBoot, firstCloud, 10)).get(11, TimeUnit.SECONDS);

            var next = setup(root.resolve("after-deploy-restart"), true);
            var nextCloud = cloud(next, drive);
            var nextBoot = withShutdown(next, nextCloud, drive, target, service);
            var newBackup = drive.shutdownHistory("system", service).getFirst();
            assertThat(newBackup.owner().lineage()).isEqualTo(preDeploy.backupId());
            nextBoot.run(null);
            assertThat(nextBoot.recovery().fileId()).isEqualTo(newBackup.fileId());
            assertThat(next.lessons().list()).extracting(Lesson.Summary::name).containsExactly("Edits after deploy");
            assertThat(drive.deploymentHistory("system")).extracting(GoogleDriveBackupClient.DeploymentArchive::fileId)
                .containsExactly(preDeploy.fileId());
            assertThat(remote.deletes).isEmpty();
            nextBoot.shutdown();
            nextCloud.shutdown();
            firstBoot.shutdown();
            firstCloud.shutdown();
            deployment.shutdown();
            cloud.shutdown();
        }
    }

    @Test
    void verifiedDeploymentFreezesWritesRestoresExactOperationAndKeepsTwoSystemArchives() throws Exception {
        try (var remote = new Drive()) {
            String current = "1".repeat(40);
            Setup old = setup(root.resolve("old"), false);
            old.lessons().create(new Lesson.Draft("Only the snapshot", "", List.of()));
            remote.addBackup("manual");
            for (String target : List.of("2".repeat(40), "3".repeat(40), "4".repeat(40))) {
                var drive = remote.client(clock, "refresh", "folder");
                var cloud = new CloudBackupService(true, old.backups(), old.maintenance(), drive, clock);
                var deployment = deployment(old, cloud, drive, current, false);
                var controller = new DeploymentBackupController(deployment, "x".repeat(32));
                var mvc = MockMvcBuilders.standaloneSetup(controller).setControllerAdvice(new ApiErrors()).build();
                String route = "/api/admin/deployment/" + target + "/backup";
                mvc.perform(post(route)).andExpect(status().isForbidden());
                mvc.perform(post(route).header("Authorization", "Bearer " + "x".repeat(32))).andExpect(status().isAccepted());
                var verified = deploymentFinished(deployment, target);
                assertThat(verified.state()).isEqualTo("VERIFIED");
                assertThat(old.maintenance().deploymentLocked()).isTrue();
                var blockedWrite = new MockHttpServletRequest("POST", "/api/lessons");
                var response = new org.springframework.mock.web.MockHttpServletResponse();
                old.maintenance().doFilter(blockedWrite, response, (request, reply) -> fail("Write reached the application"));
                assertThat(response.getStatus()).isEqualTo(503);
                assertThatThrownBy(() -> deployment.release(target, false)).hasMessage("DEPLOYMENT_RELEASE_DENIED");
                deployment.claimDispatch(target);
                assertThatThrownBy(() -> deployment.claimDispatch(target)).hasMessage("DEPLOYMENT_ALREADY_DISPATCHED");
                assertThat(drive.history("folder")).extracting(GoogleDriveBackupClient.Backup::id).containsExactly("manual");
                assertThatThrownBy(() -> drive.deleteBackup("folder", verified.fileId(), GoogleDriveBackupClient.DeleteMode.PERMANENT))
                    .hasMessage("CLOUD_BACKUP_DELETE_TARGET");
                Setup next = setup(root.resolve("new-" + target.charAt(0)), true);
                var newDrive = remote.client(clock, "refresh", "folder");
                var newCloud = new CloudBackupService(true, next.backups(), next.maintenance(), newDrive, clock);
                var recovery = deployment(next, newCloud, newDrive, target, true);
                assertThat(next.maintenance().startupReady()).isFalse();
                recovery.run(null);
                assertThat(next.maintenance().startupReady()).isTrue();
                assertThat(recovery.recovery().backupId()).isEqualTo(verified.backupId());
                assertThat(recovery.recovery().fileId()).isEqualTo(verified.fileId());
                assertThat(next.lessons().list()).extracting(Lesson.Summary::name).containsExactly("Only the snapshot");
                String generation = next.maintenance().generation();
                recovery.run(null);
                assertThat(next.maintenance().generation()).isEqualTo(generation);
                deployment.shutdown();
                cloud.shutdown();
                recovery.shutdown();
                newCloud.shutdown();
                current = target;
                old = next;
            }
            var drive = remote.client(clock, "refresh", "");
            assertThat(remote.systemFolders.get()).isOne();
            assertThat(drive.deploymentHistory(drive.systemFolder(false))).hasSize(2);
            assertThat(remote.deletes).hasSize(1).doesNotContain("manual");
            var empty = setup(root.resolve("fresh"), true);
            var cloud = new CloudBackupService(true, empty.backups(), empty.maintenance(), drive, clock);
            var wrong = deployment(empty, cloud, drive, "5".repeat(40), true);
            wrong.run(null);
            assertThat(wrong.recovery().state()).isEqualTo("FAILED");
            assertThat(empty.maintenance().startupReady()).isFalse();
            assertThat(empty.lessons().list()).isEmpty();
            wrong.shutdown();
            cloud.shutdown();
        }
    }

    @Test
    void failedPrepareReleasesWritesAndExplicitReleaseDisarmsRecoveryWithoutRemovingTheBackup() throws Exception {
        try (var remote = new Drive()) {
            String source = "1".repeat(40), target = "2".repeat(40);
            var setup = setup();
            setup.lessons().create(new Lesson.Draft("Keep me", "", List.of()));
            var drive = remote.client(clock, "refresh", "folder");
            var cloud = new CloudBackupService(true, setup.backups(), setup.maintenance(), drive, clock);
            var deployment = deployment(setup, cloud, drive, source, false);
            try {
                remote.quota = Map.of("limit", "10", "usage", "10");
                deployment.prepare(target);
                assertThat(deploymentFinished(deployment, target).state()).isEqualTo("FAILED");
                assertThat(setup.maintenance().deploymentLocked()).isFalse();
                assertThat(remote.inits.get()).isZero();
                remote.quota = Map.of("limit", "1000000", "usage", "50");
                deployment.prepare(target);
                var verified = deploymentFinished(deployment, target);
                assertThat(verified.state()).isEqualTo("VERIFIED");

                var corrupted = setup(root.resolve("corrupted"), true);
                byte[] good = remote.archiveData.get(verified.fileId());
                byte[] bad = good.clone();
                bad[bad.length - 1] ^= 1;
                remote.archiveData.put(verified.fileId(), bad);
                var rejected = deployment(corrupted, cloud, drive, target, true);
                rejected.run(null);
                assertThat(rejected.recovery().state()).isEqualTo("FAILED");
                assertThat(corrupted.maintenance().startupReady()).isFalse();
                assertThat(corrupted.lessons().list()).isEmpty();
                rejected.shutdown();
                remote.archiveData.put(verified.fileId(), good);

                var existing = setup(root.resolve("existing"), true);
                existing.lessons().create(new Lesson.Draft("Keep local", "", List.of()));
                var recovery = deployment(existing, cloud, drive, target, true);
                recovery.run(null);
                assertThat(recovery.recovery().state()).isEqualTo("EXISTING");
                assertThat(existing.lessons().list()).extracting(Lesson.Summary::name).containsExactly("Keep local");
                recovery.shutdown();

                deployment.claimDispatch(target);
                deployment.release(target, true);
                assertThat(setup.maintenance().deploymentLocked()).isFalse();
                assertThat(drive.deploymentHistory(drive.systemFolder(false))).extracting(GoogleDriveBackupClient.DeploymentArchive::state)
                    .containsExactly("ABORTED");
                assertThat(remote.deletes).isEmpty();
            } finally {
                deployment.shutdown();
                cloud.shutdown();
            }
        }
    }

    @Test
    void preDeployBackupOutlastsADriveOutageAndLogsOnlyTheSafeReason() throws Exception {
        String source = "1".repeat(40), target = "2".repeat(40);
        var logger = (ch.qos.logback.classic.Logger) org.slf4j.LoggerFactory.getLogger(GoogleDriveBackupClient.class);
        // "publish" loses the READY acknowledgement after Drive has already stored it.
        for (var mode : List.of("quota", "publish", "permanent", "uncertain")) {
            var logs = new ch.qos.logback.core.read.ListAppender<ch.qos.logback.classic.spi.ILoggingEvent>();
            logs.start();
            logger.addAppender(logs);
            try (var remote = new Drive()) {
                var setup = setup(root.resolve(mode), false);
                setup.lessons().create(new Lesson.Draft("Keep me", "", List.of()));
                var drive = remote.client(clock, "refresh", "folder");
                var cloud = cloud(setup, drive);
                cloud.handoffWaits = List.of(Duration.ofMillis(5), Duration.ofMillis(5));
                var deployment = deployment(setup, cloud, drive, source, false);
                try {
                    remote.outagePath = "/drive/v3/about";
                    // Five rejections exceed the client's own four attempts.
                    remote.outages.set(mode.equals("publish") ? 4 : mode.equals("uncertain") ? 99 : 5);
                    remote.outageAfterCommit = mode.equals("publish");
                    if (mode.equals("uncertain")) {
                        remote.outagePath = "/drive/v3/files/backup-1";
                        remote.outageMethod = "PATCH";
                    }
                    if (mode.equals("permanent")) { remote.outageStatus = 404; remote.outageReason = "notFound"; }
                    deployment.prepare(target);
                    var result = deploymentFinished(deployment, target);
                    var messages = logs.list.stream().map(event -> event.getFormattedMessage()).toList();
                    if (mode.equals("uncertain")) {
                        // The ZIP reached Drive, so writes stay locked until the archive is explicitly disarmed.
                        assertThat(result.error()).isEqualTo("CLOUD_BACKUP_REMOTE");
                        assertThat(setup.maintenance().deploymentLocked()).isTrue();
                        remote.outages.set(0);
                        deployment.release(target, true);
                        assertThat(setup.maintenance().deploymentLocked()).isFalse();
                        continue;
                    }
                    if (mode.equals("permanent")) {
                        assertThat(result.error()).isEqualTo("CLOUD_BACKUP_REMOTE");
                        assertThat(remote.outages.get()).isEqualTo(4);
                        assertThat(setup.maintenance().deploymentLocked()).isFalse();
                        assertThat(messages).containsExactly(
                            "Google Drive rejected a request (call=api method=GET status=404 reason=notFound)");
                        remote.outages.set(0);
                        deployment.prepare(target);
                        assertThat(deploymentFinished(deployment, target).state()).isEqualTo("VERIFIED");
                    } else {
                        assertThat(result.state()).isEqualTo("VERIFIED");
                        assertThat(remote.inits.get()).isOne();
                        assertThat(messages).hasSize(1).allMatch(line -> line.contains("status=503"));
                    }
                    assertThat(messages).noneMatch(line -> line.contains("private detail") || line.contains("http"));
                    assertThat(drive.deploymentHistory("system")).extracting(GoogleDriveBackupClient.DeploymentArchive::state)
                        .containsExactly("READY");
                } finally {
                    deployment.shutdown();
                    cloud.shutdown();
                }
            } finally { logger.detachAppender(logs); }
        }
    }

    @Test
    void firstSupabaseDeploymentUsesThePreDeployBackupAndLaterRestartsNeedOnlyTheDatabase() throws Exception {
        org.junit.jupiter.api.Assumptions.assumeTrue(FakeSupabase.available(), "Set MEYU_SUPABASE_TEST_DB for real PostgreSQL verification");
        String first = "1".repeat(40), second = "2".repeat(40), third = "3".repeat(40);
        try (var remote = new Drive(); var supabase = new FakeSupabase()) {
            var drive = remote.client(clock, "refresh", "folder");
            // An earlier trial import is in the project but no production server has used it yet.
            var trial = onDatabase("trial", supabase, drive, "4".repeat(40), false);
            trial.setup().lessons().create(new Lesson.Draft("Trial data", "", List.of()));
            trial.close();

            var files = setup(root.resolve("files"), false);
            files.lessons().create(new Lesson.Draft("Production data", "", List.of()));
            var oldCloud = cloud(files, drive);
            var old = deployment(files, oldCloud, drive, first, false);
            old.prepare(second);
            var backup = deploymentFinished(old, second);

            var cutover = onDatabase("cutover", supabase, drive, second, true);
            assertThat(cutover.deployment().recovery()).isEqualTo(
                new DeploymentBackup.Recovery("RESTORED", second, second, backup.backupId(), backup.fileId()));
            assertThat(cutover.setup().lessons().list()).extracting(Lesson.Summary::name).containsExactly("Production data");
            cutover.setup().lessons().create(new Lesson.Draft("Saved online", "", List.of()));
            cutover.close();

            // Render wiped the disk without a shutdown backup.
            var restarted = onDatabase("restarted", supabase, drive, second, true);
            assertThat(restarted.setup().lessons().list()).hasSize(2);
            restarted.deployment().prepare(third);
            var next = deploymentFinished(restarted.deployment(), third);
            assertThat(next.state()).isEqualTo("VERIFIED");

            var deployed = onDatabase("deployed", supabase, drive, third, true);
            assertThat(deployed.deployment().recovery()).isEqualTo(
                new DeploymentBackup.Recovery("DATABASE", third, third, next.backupId(), next.fileId()));
            assertThat(deployed.setup().lessons().list()).hasSize(2);
            assertThat(drive.deploymentHistory("system")).extracting(GoogleDriveBackupClient.DeploymentArchive::state)
                .containsOnly("RECOVERED");
            restarted.close();

            // Supabase is switched off for a while and then on again: the edits made in between must win.
            String fourth = "4".repeat(40), fifth = "5".repeat(40);
            deployed.deployment().prepare(fourth);
            assertThat(deploymentFinished(deployed.deployment(), fourth).state()).isEqualTo("VERIFIED");
            deployed.close();
            var plain = setup(root.resolve("plain"), true);
            var plainCloud = cloud(plain, drive);
            var switchedOff = deployment(plain, plainCloud, drive, fourth, true);
            switchedOff.run(null);
            assertThat(plain.lessons().list()).hasSize(2);
            plain.lessons().create(new Lesson.Draft("Without Supabase", "", List.of()));
            switchedOff.prepare(fifth);
            assertThat(deploymentFinished(switchedOff, fifth).state()).isEqualTo("VERIFIED");
            switchedOff.shutdown();
            plainCloud.shutdown();
            var switchedOn = onDatabase("switched-on", supabase, drive, fifth, true);
            assertThat(switchedOn.setup().lessons().list()).hasSize(3);
            switchedOn.setup().lessons().create(new Lesson.Draft("Newest", "", List.of()));
            switchedOn.close();

            // Drive still offers the used ZIP, for example because marking it failed. The database stays in charge.
            var used = drive.deploymentHistory("system").stream().filter(item -> item.target().equals(fifth)).findFirst().orElseThrow();
            drive.markDeployment("system", used, "READY");
            var again = onDatabase("again", supabase, drive, fifth, true);
            assertThat(again.setup().lessons().list()).hasSize(4);
            again.close();

            FakeSupabase.sql("DROP SCHEMA meyu_runtime CASCADE");
            var emptied = start("emptied", supabase, drive, "6".repeat(40), true);
            Thread.sleep(1500);
            assertThat(emptied.setup().maintenance().startupReady()).isFalse();
            emptied.close();
            old.shutdown();
            oldCloud.shutdown();
        }
    }

    private record OnDatabase(Setup setup, DurableStorage database, CloudBackupService cloud, DeploymentBackup deployment) {
        void close() {
            setup.maintenance().beginShutdown();
            deployment.shutdown();
            cloud.shutdown();
            database.close();
        }
    }

    private OnDatabase start(String disk, FakeSupabase supabase, GoogleDriveBackupClient drive, String commit, boolean recovery)
            throws Exception {
        Path directory = Files.createDirectories(root.resolve(disk));
        var setup = setup(directory, recovery);
        var database = new DurableStorage(supabase.config(), setup.maintenance(), json);
        var cloud = cloud(setup, drive);
        var deployment = recovery ? deployment(setup, cloud, drive, commit, true)
            : new DeploymentBackup(setup.maintenance(), setup.backups(), cloud, drive, false, false, commit, new MockEnvironment());
        deployment.useDatabase(database);
        deployment.run(null);
        return new OnDatabase(setup, database, cloud, deployment);
    }

    private OnDatabase onDatabase(String disk, FakeSupabase supabase, GoogleDriveBackupClient drive, String commit, boolean recovery)
            throws Exception {
        var started = start(disk, supabase, drive, commit, recovery);
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (!started.setup().maintenance().startupReady() || recovery && started.deployment().recovery().state().equals("PENDING")) {
            assertThat(System.nanoTime()).as("startup").isLessThan(deadline);
            Thread.sleep(20);
        }
        return started;
    }

    private static DeploymentBackup.Job deploymentFinished(DeploymentBackup deployment, String target) throws Exception {
        long deadline = System.nanoTime() + Duration.ofSeconds(15).toNanos();
        while (System.nanoTime() < deadline) {
            var result = deployment.status(target);
            if (!result.state().equals("PREPARING")) return result;
            Thread.sleep(15);
        }
        throw new AssertionError("Deployment backup did not finish");
    }

    @Test
    void disabledAndUnconfiguredAreIdleAndTeachersAloneCanStartCloudOperations() throws Exception {
        try (var remote = new Drive()) {
            var setup = setup();
            var disabled = new CloudBackupService(false, setup.backups, setup.maintenance, remote.client(clock, "refresh", "folder"), clock);
            var missing = new CloudBackupService(true, setup.backups, setup.maintenance, remote.client(clock, "", "folder"), clock);
            var ready = new CloudBackupService(true, setup.backups, setup.maintenance, remote.client(clock, "refresh", "folder"), clock);
            try {
                assertThat(disabled.status().state()).isEqualTo(CloudBackupService.State.DISABLED);
                assertThat(missing.status().state()).isEqualTo(CloudBackupService.State.NOT_CONFIGURED);
                assertThatThrownBy(disabled::checkConnection).hasMessage("CLOUD_BACKUP_DISABLED");
                assertThatThrownBy(() -> missing.start(setup.maintenance.generation())).hasMessage("CLOUD_BACKUP_NOT_CONFIGURED");
                var teachers = new TeacherSessions("access", false, "127.0.0.1", "none", clock);
                var teacher = new MockHttpServletRequest();
                var teacherSession = new MockHttpSession();
                teacher.setSession(teacherSession);
                teachers.unlock(teacher, "access");
                var student = new MockHttpServletRequest();
                var studentSession = new MockHttpSession();
                student.setSession(studentSession);
                teachers.join(student, key -> null);
                var mvc = MockMvcBuilders.standaloneSetup(new CloudBackupController(ready, teachers))
                    .setControllerAdvice(new ApiErrors()).build();
                mvc.perform(get(API + "/status").session(studentSession)).andExpect(status().isForbidden());
                mvc.perform(post(API + "/check").session(studentSession).header("Origin", "http://localhost"))
                    .andExpect(status().isForbidden());
                mvc.perform(post(API + "/delete").session(studentSession).header("Origin", "http://localhost")
                    .contentType("application/json").content("{\"id\":\"old\",\"mode\":\"PERMANENT\",\"confirmed\":true}"))
                    .andExpect(status().isForbidden());
                mvc.perform(post(API + "/start").session(studentSession).header("Origin", "http://localhost")
                    .header(DataMaintenance.GENERATION_HEADER, setup.maintenance.generation())).andExpect(status().isForbidden());
                mvc.perform(post(API + "/start").session(teacherSession)).andExpect(status().isForbidden());
                mvc.perform(post(API + "/start").session(teacherSession).header("Origin", "http://localhost"))
                    .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STORAGE_GENERATION_CONFLICT"));
                mvc.perform(get(API + "/status").session(teacherSession)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.state").value("READY")).andExpect(jsonPath("$.refreshToken").doesNotExist());
                assertThat(remote.tokens.get()).isZero();
                assertManualBackup(setup);
                mvc.perform(post(API + "/check").session(teacherSession).header("Origin", "http://localhost"))
                    .andExpect(status().isAccepted());
                assertThat(completed(ready).connection()).isEqualTo(CloudBackupService.Connection.CONNECTED);
            } finally {
                disabled.shutdown();
                missing.shutdown();
                ready.shutdown();
            }
        }
    }

    @Test
    void refreshesBeforeExpiryAndFindsOnlyTheManagedFolderAfterRestart() throws Exception {
        try (var remote = new Drive()) {
            var time = new MutableClock();
            var client = remote.client(time, "refresh", "");
            assertThat(client.checkFolder()).isEqualTo("folder");
            assertThat(client.checkFolder()).isEqualTo("folder");
            assertThat(remote.tokens.get()).isOne();
            assertThat(remote.folders.get()).isOne();
            time.now = time.now.plusSeconds(3500);
            client.checkFolder();
            assertThat(remote.tokens.get()).isOne();
            time.now = time.now.plusSeconds(45);
            client.checkFolder();
            assertThat(remote.tokens.get()).isEqualTo(2);
            assertThat(remote.client(time, "refresh", "").checkFolder()).isEqualTo("folder");
            assertThat(remote.folders.get()).isOne();
            remote.revoked = true;
            time.now = time.now.plusSeconds(3600);
            assertThatThrownBy(client::checkFolder).hasMessage("CLOUD_BACKUP_AUTH");
        }
    }

    @Test
    void verifiedUploadUsesAnImmutableLeaseAndReconcilesALostFinalResponse() throws Exception {
        var setup = setup();
        var lesson = setup.lessons.create(new Lesson.Draft("Before snapshot", "", List.of()));
        try (var remote = new Drive()) {
            remote.pauseUpload = true;
            remote.lostResponse = true;
            var service = new CloudBackupService(true, setup.backups, setup.maintenance, remote.client(clock, "refresh", "folder"), clock);
            try {
                service.start(setup.maintenance.generation());
                assertThat(remote.uploadEntered.await(8, TimeUnit.SECONDS)).isTrue();
                var dir = onlyLease();
                Files.setLastModifiedTime(dir, FileTime.from(clock.instant().minus(Duration.ofHours(1))));
                setup.backups.expire();
                assertThat(dir).exists();
                assertThatThrownBy(() -> service.start(setup.maintenance.generation())).hasMessage("CLOUD_BACKUP_BUSY");
                var read = setup.maintenance.lock.readLock();
                assertThat(read.tryLock()).isTrue();
                try {
                    setup.lessons.update(lesson.id(), lesson.revision(), new Lesson.Draft("After snapshot", "", List.of()));
                } finally { read.unlock(); }
                // A local ZIP can be prepared while network upload is blocked, proving the backup mutex is free.
                assertManualBackup(setup);
                remote.resumeUpload.countDown();
                var status = completed(service);
                assertThat(status.state()).isEqualTo(CloudBackupService.State.SUCCESS);
                assertThat(status.lastSuccess().bytes()).isEqualTo(remote.uploaded.length);
                assertThat(status.lastSuccess().sha256()).isEqualTo(hash(remote.uploaded));
                assertThat(status.lastSuccess().backupId().toString()).isEqualTo(remote.file.path("appProperties").path("backupId").asText());
                assertThat(status.lastSuccess().snapshotAt().toString()).isEqualTo(remote.file.path("appProperties").path("snapshotAt").asText());
                assertThat(remote.inits.get()).isOne();
                assertThat(remote.probes.get()).isOne();
                assertThat(dir).doesNotExist();
                try (var zip = new ZipInputStream(new ByteArrayInputStream(remote.uploaded))) {
                    for (var entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
                        if (entry.getName().equals("data/lessons/" + lesson.id() + ".json")) {
                            assertThat(json.readValue(zip.readAllBytes(), Lesson.class).draft().name()).isEqualTo("Before snapshot");
                            return;
                        }
                    }
                    throw new AssertionError("Lesson missing from snapshot");
                }
            } finally { remote.resumeUpload.countDown(); service.shutdown(); }
        }
    }

    @Test
    void rejectsChecksumAndSizeMismatchAndReportsAuthorizationQuotaAndNetworkFailures() throws Exception {
        var setup = setup();
        setup.lessons.create(new Lesson.Draft("Lesson", "", List.of()));
        try (var remote = new Drive()) {
            var service = new CloudBackupService(true, setup.backups, setup.maintenance, remote.client(clock, "refresh", "folder"), clock);
            try {
                for (var mode : List.of("checksum", "size", "quota", "remote", "network", "permission", "auth")) {
                    remote.error = mode;
                    remote.revoked = mode.equals("auth");
                    service.start(setup.maintenance.generation());
                    var result = completed(service);
                    assertThat(result.error()).isEqualTo(switch (mode) {
                        case "checksum", "size" -> "CLOUD_BACKUP_INTEGRITY";
                        default -> "CLOUD_BACKUP_" + mode.toUpperCase(java.util.Locale.ROOT);
                    });
                    assertThat(result.lastSuccess()).isNull();
                    try (var files = Files.list(setup.maintenance.work)) {
                        assertThat(files.noneMatch(path -> path.getFileName().toString().startsWith("cloud-"))).isTrue();
                    }
                }
                assertThat(service.status().state()).isEqualTo(CloudBackupService.State.AUTH_REQUIRED);
                assertManualBackup(setup);
            } finally { service.shutdown(); }
        }
    }

    @Test
    void avoidsCreatingASnapshotWhenAClassroomIsOpen() throws Exception {
        var setup = setup();
        setup.rooms.create("teacher", GameDeck.prepare(GameDeck.Mode.FARM, null));
        try (var remote = new Drive()) {
            var service = new CloudBackupService(true, setup.backups, setup.maintenance, remote.client(clock, "refresh", "folder"), clock);
            try {
                service.start(setup.maintenance.generation());
                assertThat(completed(service).error()).isEqualTo("CLOUD_BACKUP_ACTIVE_WORK");
                assertThat(remote.tokens.get()).isZero();
            } finally { service.shutdown(); }
        }
    }

    @Test
    void resumableRetryReusesTheFileIdAndContinuesFromDriveAcknowledgedBytes() throws Exception {
        byte[] data = new byte[2 * 1024 * 1024 + 71];
        new java.util.Random(42).nextBytes(data);
        var path = Files.write(root.resolve("test-upload.zip"), data);
        var manifest = new DataBackupArchive.Manifest(1, "Meyu", "1.0.0", clock.instant(), 0, 0, 0, 0, 0, 0, List.of());
        try (var remote = new Drive()) {
            remote.retryInit = true;
            remote.retryChunk = true;
            var client = remote.client(clock, "refresh", "folder");
            var snapshot = new DataBackupService.CloudSnapshot(path, "Meyu-Backup-20260101-120000.zip", manifest, () -> {});
            var progress = new java.util.ArrayList<Long>();
            var archive = new GoogleDriveBackupClient.Archive(UUID.randomUUID(), snapshot, data.length, hash(data), "");
            client.upload(archive, client.checkFolder(), progress::add, () -> {});
            assertThat(remote.initIds).hasSize(2);
            assertThat(remote.initIds.stream().distinct().count()).isOne();
            assertThat(remote.probes.get()).isOne();
            assertThat(progress).containsExactly(1024L * 1024, 2L * 1024 * 1024);
            assertThat(remote.uploadContentSize).isEqualTo(data.length);
            assertThat(remote.uploaded).isEqualTo(data);
        }
    }

    @Test
    void quotaIsExplicitlyRefreshedAndCheckedBeforeUpload() throws Exception {
        try (var remote = new Drive()) {
            var setup = setup();
            var service = new CloudBackupService(true, setup.backups, setup.maintenance, remote.client(clock, "refresh", "folder"), clock);
            try {
                remote.quota = Map.of("usage", "50");
                service.refresh();
                assertThat(completed(service).quota().available()).isNull();
                remote.quota = Map.of("limit", "100", "usage", "101", "usageInDrive", "80", "usageInDriveTrash", "7");
                service.refresh();
                assertThat(completed(service).quota()).isEqualTo(new GoogleDriveBackupClient.Quota(100L, 101L, 80L, 7L, 0L));
                service.start(setup.maintenance.generation());
                assertThat(completed(service).error()).isEqualTo("CLOUD_BACKUP_QUOTA");
                assertThat(remote.inits.get()).isZero();
                remote.quota = Map.of("limit", "10000000", "usage", "200");
                service.start(setup.maintenance.generation());
                var uploaded = completed(service);
                assertThat(uploaded.state()).isEqualTo(CloudBackupService.State.SUCCESS);
                assertThat(uploaded.quota().available()).isEqualTo(9_999_800L);
                assertThat(remote.quotaCalls.get()).isEqualTo(5);
                remote.quota = null;
                service.refresh();
                var stale = completed(service);
                assertThat(stale.quotaStale()).isTrue();
                assertThat(stale.quota()).isEqualTo(uploaded.quota());
            } finally { service.shutdown(); }
        }
    }

    @Test
    void deletesOnlyManagedArchivesAndKeepsAnotherVerifiedCopy() throws Exception {
        try (var remote = new Drive()) {
            var setup = setup();
            var service = new CloudBackupService(true, setup.backups, setup.maintenance, remote.client(clock, "refresh", "folder"), clock);
            var permanent = GoogleDriveBackupClient.DeleteMode.PERMANENT;
            try {
                remote.addBackup("old");
                remote.archives.put("personal", Map.of("id", "personal", "name", "Personal.zip"));
                assertThatThrownBy(() -> service.delete("old", permanent, false)).hasMessage("CLOUD_BACKUP_DELETE_CONFIRM");
                service.delete("personal", permanent, true);
                assertThat(completed(service).managementError()).isEqualTo("CLOUD_BACKUP_DELETE_TARGET");
                service.delete("old", permanent, true);
                assertThat(completed(service).managementError()).isEqualTo("CLOUD_BACKUP_LAST");
                assertThat(remote.deletes).isEmpty();
                remote.addBackup("keep");
                service.refresh();
                assertThat(completed(service).history()).hasSize(2);
                remote.deleteFails = true;
                service.delete("old", permanent, true);
                var failed = completed(service);
                assertThat(failed.managementError()).isNotNull();
                assertThat(failed.managementMessage()).isNull();
                assertThat(failed.history()).extracting(GoogleDriveBackupClient.Backup::id).contains("old");
                remote.deleteFails = false;
                int quotaCalls = remote.quotaCalls.get();
                service.delete("old", permanent, true);
                var deleted = completed(service);
                assertThat(deleted.managementMessage()).isEqualTo("CLOUD_BACKUP_DELETED_PERMANENT");
                assertThat(deleted.history()).extracting(GoogleDriveBackupClient.Backup::id).containsExactly("keep");
                assertThat(remote.deletes).containsExactly("old");
                assertThat(remote.quotaCalls.get()).isEqualTo(quotaCalls + 1);
                assertManualBackup(setup);
            } finally { service.shutdown(); }
        }
    }

    @Test
    void oldRetentionPolicyNeverDeletesArchivesAndUploadsStillSerializeAgainstDelete() throws Exception {
        try (var remote = new Drive()) {
            var setup = setup();
            var service = new CloudBackupService(true, setup.backups, setup.maintenance, remote.client(clock, "refresh", "folder"), clock);
            var permanent = GoogleDriveBackupClient.DeleteMode.PERMANENT;
            try {
                remote.addBackup("old");
                assertThatThrownBy(() -> service.retention(permanent, false)).hasMessage("CLOUD_BACKUP_DELETE_CONFIRM");
                service.retention(permanent, true);
                assertThat(completed(service).retentionMode()).isEqualTo(permanent);
                assertThat(service.status().retentionCount()).isZero();
                assertThat(remote.deletes).isEmpty();
                remote.error = "quota";
                service.start(setup.maintenance.generation());
                assertThat(completed(service).state()).isEqualTo(CloudBackupService.State.FAILED);
                assertThat(remote.deletes).isEmpty();
                remote.error = "";
                remote.pauseUpload = true;
                service.start(setup.maintenance.generation());
                assertThat(remote.uploadEntered.await(10, TimeUnit.SECONDS)).isTrue();
                assertThatThrownBy(() -> service.delete("old", permanent, true)).hasMessage("CLOUD_BACKUP_BUSY");
                remote.resumeUpload.countDown();
                var finished = completed(service);
                assertThat(finished.state()).isEqualTo(CloudBackupService.State.SUCCESS);
                assertThat(remote.deletes).isEmpty();
                assertThat(finished.history()).extracting(GoogleDriveBackupClient.Backup::id).contains("old").hasSize(2);
                service.delete("old", permanent, true);
                var remaining = completed(service).history().getFirst();
                assertThat(remote.deletes).containsExactly("old");
                service.delete(remaining.id(), permanent, true);
                assertThat(completed(service).managementError()).isEqualTo("CLOUD_BACKUP_LAST");
            } finally { service.shutdown(); }
        }
    }

    private Path onlyLease() throws IOException {
        try (var paths = Files.list(root.resolve(".meyu-backup"))) {
            return paths.filter(path -> path.getFileName().toString().startsWith("cloud-")).findFirst().orElseThrow();
        }
    }

    private static CloudBackupService.Status completed(CloudBackupService service) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            var result = service.status();
            if (!result.busy()) return result;
            Thread.sleep(15);
        }
        throw new AssertionError("Cloud job did not finish");
    }

    private static void assertManualBackup(Setup setup) {
        var ticket = setup.backups.prepareDownload("teacher");
        var zip = new ByteArrayOutputStream();
        setup.backups.download("teacher", ticket.token(), (filename, size) -> zip);
        assertThat(zip.size()).isPositive();
    }

    private static String hash(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (java.security.NoSuchAlgorithmException failure) { throw new AssertionError(failure); }
    }

    private static final class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-01-01T00:00:00Z");
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    private final class Drive implements AutoCloseable {
        private final HttpServer server;
        private final URI origin;
        private final AtomicInteger tokens = new AtomicInteger();
        private final AtomicInteger folders = new AtomicInteger();
        private final AtomicInteger systemFolders = new AtomicInteger();
        private final AtomicInteger inits = new AtomicInteger();
        private final AtomicInteger probes = new AtomicInteger();
        private final AtomicInteger ids = new AtomicInteger();
        private final AtomicInteger quotaCalls = new AtomicInteger();
        private final Map<String, Map<String, Object>> archives = new ConcurrentHashMap<>();
        private final Map<String, byte[]> archiveData = new ConcurrentHashMap<>();
        private final ConcurrentLinkedQueue<String> deletes = new ConcurrentLinkedQueue<>();
        private final ConcurrentLinkedQueue<String> initIds = new ConcurrentLinkedQueue<>();
        private final CountDownLatch uploadEntered = new CountDownLatch(1);
        private final CountDownLatch resumeUpload = new CountDownLatch(1);
        private final AtomicInteger outages = new AtomicInteger();
        private volatile String outagePath = "", outageMethod = "GET", outageReason = "backendError";
        private volatile int outageStatus = 503;
        private volatile boolean outageAfterCommit;
        private volatile boolean revoked, lostResponse, pauseUpload, retryInit, retryChunk;
        private boolean creatingFolder, creatingSystemFolder;
        private volatile String error = "";
        private volatile Map<String, String> quota = Map.of("limit", "100000000", "usage", "1000");
        private volatile String retentionMode = "TRASH";
        private final Map<String, String> systemProperties = new ConcurrentHashMap<>(Map.of("meyuResource", "deployment-folder-v1"));
        private volatile boolean deleteFails;
        private volatile JsonNode file;
        private volatile byte[] uploaded;
        private volatile long uploadContentSize;

        Drive() throws IOException {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            origin = URI.create("http://127.0.0.1:" + server.getAddress().getPort());
            server.createContext("/", this::handle);
            server.start();
        }

        GoogleDriveBackupClient client(Clock time, String refresh, String folder) {
            return new GoogleDriveBackupClient(json, time, HttpClient.newHttpClient(), origin, origin.resolve("/token"),
                "client", "secret", refresh, folder);
        }

        private Map<String, Object> folder() {
            return Map.of("id", "folder", "name", "Meyu Backups", "mimeType", "application/vnd.google-apps.folder",
                "ownedByMe", true, "shared", false, "trashed", false, "capabilities", Map.of("canAddChildren", true),
                "appProperties", Map.of("meyuResource", "backup-folder-v1", "meyuRetentionMode", retentionMode));
        }

        private Map<String, Object> systemFolder() {
            return Map.of("id", "system", "name", "Meyu-auto-backup", "mimeType", "application/vnd.google-apps.folder",
                "ownedByMe", true, "shared", false, "trashed", false, "capabilities", Map.of("canAddChildren", true),
                "appProperties", systemProperties);
        }

        private void addBackup(String id) {
            String digest = "a".repeat(64);
            archives.put(id, Map.of("id", id, "name", "Meyu-Backup-2026-01-01-000000.zip", "mimeType", "application/zip",
                "ownedByMe", true, "shared", false, "trashed", false, "parents", List.of("folder"), "size", "128",
                "sha256Checksum", digest, "appProperties", Map.of("meyuResource", "backup-archive-v1",
                    "backupId", UUID.randomUUID().toString(), "snapshotAt", "2026-01-01T00:00:00Z",
                    "formatVersion", "1", "archiveSize", "128", "archiveSha256", digest)));
        }

        private void handle(HttpExchange exchange) throws IOException {
            try (exchange) {
                String path = exchange.getRequestURI().getPath();
                String method = exchange.getRequestMethod();
                if (path.equals("/token")) {
                    String body = new String(exchange.getRequestBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
                    tokens.incrementAndGet();
                    if (!body.contains("grant_type=refresh_token")) { reply(exchange, 400, Map.of()); return; }
                    if (revoked) reply(exchange, 400, Map.of("error", "invalid_grant"));
                    else reply(exchange, 200, Map.of("access_token", "mock-access", "expires_in", 3600));
                } else if (!"Bearer mock-access".equals(exchange.getRequestHeaders().getFirst("Authorization")) || revoked) {
                    reply(exchange, 401, Map.of());
                } else if (!outageAfterCommit && method.equals(outageMethod) && path.equals(outagePath)
                    && outages.getAndUpdate(left -> Math.max(0, left - 1)) > 0) {
                    reply(exchange, outageStatus, Map.of("error", Map.of("message", "private detail",
                        "errors", List.of(Map.of("reason", outageReason)))));
                } else if (path.equals("/drive/v3/about")) {
                    quotaCalls.incrementAndGet();
                    if (quota == null) reply(exchange, 403, Map.of());
                    else if (!"fields=storageQuota".equals(exchange.getRequestURI().getQuery())) reply(exchange, 400, Map.of());
                    else reply(exchange, 200, Map.of("storageQuota", quota));
                } else if (path.equals("/drive/v3/files/root")) {
                    reply(exchange, 404, Map.of()); // What Google answers with the drive.file scope.
                } else if (path.equals("/drive/v3/files/system")) {
                    if (method.equals("PATCH")) {
                        var properties = json.readTree(exchange.getRequestBody().readAllBytes()).path("appProperties");
                        for (var property : properties.properties()) systemProperties.put(property.getKey(), property.getValue().asText());
                    }
                    reply(exchange, 200, systemFolder());
                } else if (path.equals("/drive/v3/files/folder")) {
                    if (error.equals("network")) return;
                    if (error.equals("permission")) { reply(exchange, 403, Map.of()); return; }
                    if (method.equals("PATCH")) retentionMode = json.readTree(exchange.getRequestBody().readAllBytes())
                        .path("appProperties").path("meyuRetentionMode").asText();
                    reply(exchange, 200, folder());
                } else if (path.equals("/drive/v3/files") && method.equals("GET")) {
                    String query = exchange.getRequestURI().getQuery();
                    if (query.contains("deployment-folder-v1")) {
                        creatingSystemFolder = systemFolders.get() == 0;
                        reply(exchange, 200, Map.of("files", systemFolders.get() == 0 ? List.of() : List.of(systemFolder())));
                        return;
                    }
                    if (query.contains("backup-archive-v1") || query.contains("deployment-archive-v1")
                        || query.contains("shutdown-archive-v1")) {
                        reply(exchange, 200, Map.of("files", archives.values()));
                        return;
                    }
                    creatingFolder = folders.get() == 0;
                    reply(exchange, 200, Map.of("files", folders.get() == 0 ? List.of() : List.of(folder())));
                } else if (path.equals("/drive/v3/files") && method.equals("POST")) {
                    var body = json.readTree(exchange.getRequestBody().readAllBytes());
                    if (body.path("name").asText().equals("Meyu-auto-backup")) {
                        var folder = new java.util.HashMap<>(systemFolder());
                        folder.put("id", body.path("id").asText());
                        systemFolders.incrementAndGet();
                        reply(exchange, 200, folder);
                    } else {
                        folders.incrementAndGet();
                        reply(exchange, 200, folder());
                    }
                } else if (path.equals("/drive/v3/files/generateIds")) {
                    reply(exchange, 200, Map.of("ids", List.of(creatingSystemFolder ? "system"
                        : creatingFolder ? "folder" : "backup-" + ids.incrementAndGet())));
                    creatingFolder = false;
                    creatingSystemFolder = false;
                } else if (path.equals("/upload/drive/v3/files") && method.equals("POST")) {
                    var incoming = json.readTree(exchange.getRequestBody().readAllBytes());
                    inits.incrementAndGet();
                    initIds.add(incoming.path("id").asText());
                    if (error.equals("quota")) { reply(exchange, 403, Map.of("error", Map.of("errors", List.of(Map.of("reason", "storageQuotaExceeded"))))); return; }
                    if (error.equals("remote")) { reply(exchange, 503, Map.of()); return; }
                    uploaded = null;
                    file = incoming;
                    uploadContentSize = Long.parseLong(exchange.getRequestHeaders().getFirst("X-Upload-Content-Length"));
                    if (retryInit && inits.get() == 1) { reply(exchange, 503, Map.of()); return; }
                    exchange.getResponseHeaders().set("Location", origin.resolve("/upload/drive/v3/files?upload_id=mock").toString());
                    reply(exchange, 200, null);
                } else if (path.equals("/upload/drive/v3/files") && method.equals("PUT")) {
                    String range = exchange.getRequestHeaders().getFirst("Content-Range");
                    if (range.startsWith("bytes *")) {
                        probes.incrementAndGet();
                        if (uploaded != null && uploaded.length > 0)
                            exchange.getResponseHeaders().set("Range", "bytes=0-" + (uploaded.length - 1));
                        reply(exchange, uploaded == null || uploaded.length < uploadContentSize ? 308 : 200, null);
                    } else {
                        String prefix = "bytes " + (uploaded == null ? 0 : uploaded.length) + "-";
                        if (!range.startsWith(prefix)) { reply(exchange, 400, Map.of()); return; }
                        byte[] chunk = exchange.getRequestBody().readAllBytes();
                        if (uploaded == null) uploaded = chunk;
                        else {
                            byte[] joined = java.util.Arrays.copyOf(uploaded, uploaded.length + chunk.length);
                            System.arraycopy(chunk, 0, joined, uploaded.length, chunk.length);
                            uploaded = joined;
                        }
                        uploadEntered.countDown();
                        if (pauseUpload) {
                            try { if (!resumeUpload.await(10, TimeUnit.SECONDS)) throw new IOException("Mock upload stalled"); }
                            catch (InterruptedException failure) { Thread.currentThread().interrupt(); throw new IOException(failure); }
                        }
                        if (retryChunk && uploaded.length < uploadContentSize) {
                            retryChunk = false;
                            reply(exchange, 429, Map.of());
                        } else if (uploaded.length < uploadContentSize) {
                            exchange.getResponseHeaders().set("Range", "bytes=0-" + (uploaded.length - 1));
                            reply(exchange, 308, null);
                        } else {
                            archives.put(file.path("id").asText(), Map.of("id", file.path("id").asText(), "name", file.path("name").asText(),
                                "mimeType", "application/zip", "ownedByMe", true, "shared", false, "trashed", false, "parents", file.path("parents"),
                                "appProperties", file.path("appProperties"), "size", Integer.toString(uploaded.length + (error.equals("size") ? 1 : 0)),
                                "sha256Checksum", error.equals("checksum") ? "bad-digest" : hash(uploaded)));
                            archiveData.put(file.path("id").asText(), uploaded);
                            reply(exchange, lostResponse ? 503 : 200, null);
                        }
                    }
                } else if (path.startsWith("/drive/v3/files/")) {
                    String id = path.substring("/drive/v3/files/".length());
                    if (!archives.containsKey(id)) reply(exchange, 404, Map.of());
                    else if (method.equals("DELETE") && !deleteFails) {
                        archives.remove(id);
                        deletes.add(id);
                        reply(exchange, 204, null);
                    } else if (method.equals("PATCH")) {
                        var patch = json.readTree(exchange.getRequestBody().readAllBytes());
                        if (patch.path("trashed").asBoolean()) {
                            archives.remove(id);
                            reply(exchange, 200, Map.of("id", id, "trashed", true));
                        } else {
                            var metadata = new java.util.HashMap<>(archives.get(id));
                            var properties = (tools.jackson.databind.node.ObjectNode) json.valueToTree(metadata.get("appProperties"));
                            for (var property : patch.path("appProperties").properties())
                                properties.set(property.getKey(), property.getValue());
                            metadata.put("appProperties", properties);
                            archives.put(id, metadata);
                            boolean lost = outageAfterCommit && outages.getAndUpdate(left -> Math.max(0, left - 1)) > 0;
                            reply(exchange, lost ? 503 : 200, lost ? Map.of() : metadata);
                        }
                    } else if ("alt=media".equals(exchange.getRequestURI().getQuery()) && archiveData.containsKey(id)) {
                        byte[] bytes = archiveData.get(id);
                        exchange.sendResponseHeaders(200, bytes.length);
                        exchange.getResponseBody().write(bytes);
                    } else if (method.equals("GET")) reply(exchange, 200, archives.get(id));
                    else reply(exchange, 403, Map.of());
                } else reply(exchange, 404, Map.of());
            }
        }

        private void reply(HttpExchange exchange, int status, Map<String, ?> body) throws IOException {
            if (body == null) { exchange.sendResponseHeaders(status, -1); return; }
            byte[] bytes = json.writeValueAsBytes(body);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
        }

        @Override public void close() { resumeUpload.countDown(); server.stop(0); }
    }
}
