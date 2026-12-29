package com.littleenglishquest;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;
import static org.springframework.http.HttpStatus.*;

import com.fasterxml.jackson.annotation.JsonFormat;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

@Service
final class DataBackupService {
    private static final org.slf4j.Logger LOG = LoggerFactory.getLogger(DataBackupService.class);
    private static final Duration TICKET_LIFETIME = Duration.ofMinutes(10);
    private static final long RESERVE = 16 * 1024 * 1024L;
    private static final DateTimeFormatter NAME = DateTimeFormatter.ofPattern("'Meyu-Backup-'yyyy-MM-dd-HHmmss'.zip'")
        .withZone(ZoneId.of("Asia/Ho_Chi_Minh"));
    private static final List<String> REPLACED = replacementRoots();

    record Status(DataBackupArchive.Counts data, @JsonFormat(shape = JsonFormat.Shape.STRING) Instant lastPreparedAt,
                  long maxArchiveBytes, long maxUncompressedBytes,
                  int maxEntries, long timeoutSeconds, boolean recoveryRequired) {}
    record Download(UUID token, String filename, Instant expiresAt) {}
    record Preview(UUID token, String filename, @JsonFormat(shape = JsonFormat.Shape.STRING) Instant createdAt,
                   String applicationVersion, Instant expiresAt,
                   DataBackupArchive.Counts data, boolean compatible, List<String> warnings) {}
    record Restored(DataBackupArchive.Counts data, WebsiteSettings settings, String generation) {}
    record Recovery(Boolean restored) {}
    private record Ticket(String owner, UUID token, Path path, String filename, Instant expiresAt,
                          DataBackupArchive.Manifest manifest, String generation) {}

    @FunctionalInterface private interface Work<T> { T run(Runnable check) throws IOException; }
    @FunctionalInterface interface DownloadStream { OutputStream open(String filename, long bytes) throws IOException; }

    private final DataMaintenance maintenance;
    private final DataBackupArchive archive;
    private final RoomService rooms;
    private final CurriculumPdfImports imports;
    private final WebsiteSettingsStore settings;
    private final LessonImages images;
    private final PupilStore pupils;
    private final Clock clock;
    private final long maxCompressed;
    private final long maxUncompressed;
    private final int maxEntries;
    private final Duration timeout;
    private final ReentrantLock operation = new ReentrantLock();
    private final String version = java.util.Objects.requireNonNullElse(
        DataBackupService.class.getPackage().getImplementationVersion(), "1.0.0");

    private Ticket download;
    private Ticket preview;
    private Instant lastPrepared;
    private final AtomicReference<Path> cloudLease = new AtomicReference<>();

    record CloudSnapshot(Path path, String filename, DataBackupArchive.Manifest manifest, Runnable release, String sha256, String md5)
        implements AutoCloseable {
        CloudSnapshot(Path path, String filename, DataBackupArchive.Manifest manifest, Runnable release) {
            this(path, filename, manifest, release, null, null);
        }
        @Override public void close() { release.run(); }
    }

    CloudSnapshot prepareCloudSnapshot(String generation) {
        return prepareCloudSnapshot(generation, false);
    }

    CloudSnapshot prepareCloudSnapshot(String generation, boolean deployment) {
        return prepareCloudSnapshot(generation, deployment, 0);
    }

    CloudSnapshot prepareShutdownSnapshot(long deadline) {
        return prepareCloudSnapshot(maintenance.generation(), false, deadline);
    }

    private CloudSnapshot prepareCloudSnapshot(String generation, boolean deployment, long deadline) {
        return privileged(check -> {
            requireHealthy();
            fetchImages();
            return exclusive(deadline, () -> {
                boolean shutdown = deadline != 0;
                if (!shutdown && maintenance.shuttingDown()) throw busy();
                if (!deployment && maintenance.deploymentLocked()) throw busy();
                if (!maintenance.generation().equals(generation)) throw DataMaintenance.generationConflict();
                if ((!shutdown && rooms.hasActiveClassroom()) || imports.hasPendingImport())
                    throw new RoomError(CONFLICT, "CLOUD_BACKUP_ACTIVE_WORK");
                if (cloudLease.get() != null || (deployment || shutdown) && preview != null) throw busy();
                Path directory = Files.createTempDirectory(maintenance.work, "cloud-");
                boolean success = false;
                try {
                    Instant now = clock.instant();
                    String filename = NAME.format(now);
                    Path file = directory.resolve(filename);
                    var sha256 = digest("SHA-256");
                    var md5 = digest("MD5");
                    var manifest = archive.write(maintenance.root, file, version, now, () -> {
                        if (shutdown) checkShutdownDeadline(deadline);
                        else if (Thread.currentThread().isInterrupted()) throw busy();
                        check.run();
                    }, sha256, md5);
                    cloudLease.set(directory);
                    success = true;
                    var closed = new AtomicBoolean();
                    return new CloudSnapshot(file, filename, manifest, () -> {
                        if (!closed.compareAndSet(false, true)) return;
                        try { cleanup(directory); }
                        finally { cloudLease.compareAndSet(directory, null); }
                    }, java.util.HexFormat.of().formatHex(sha256.digest()), java.util.HexFormat.of().formatHex(md5.digest()));
                } finally {
                    if (!success) cleanup(directory);
                }
            });
        });
    }

    DataBackupService(DataMaintenance maintenance, JsonMapper json, RoomService rooms, CurriculumPdfImports imports,
                      WebsiteSettingsStore settings, LessonImages images, PupilStore pupils, Clock clock,
                      @Value("${quest.backup.max-archive-bytes}") long maxCompressed,
                      @Value("${quest.backup.max-uncompressed-bytes}") long maxUncompressed,
                      @Value("${quest.backup.max-entries}") int maxEntries,
                      @Value("${quest.backup.timeout}") Duration timeout) {
        if (maxCompressed <= 0 || maxCompressed > 1_073_741_824L || maxUncompressed < maxCompressed
            || maxUncompressed > 2_147_483_648L || maxEntries <= 0 || maxEntries > 30_000
            || timeout.isZero() || timeout.isNegative() || timeout.compareTo(Duration.ofHours(1)) > 0) {
            throw new IllegalArgumentException("Invalid backup limits");
        }
        this.maintenance = maintenance;
        this.archive = new DataBackupArchive(json, maxCompressed, maxUncompressed, maxEntries);
        this.rooms = rooms;
        this.imports = imports;
        this.settings = settings;
        this.images = images;
        this.pupils = pupils;
        this.clock = clock;
        this.maxCompressed = maxCompressed;
        this.maxUncompressed = maxUncompressed;
        this.maxEntries = maxEntries;
        this.timeout = timeout;
    }

    static java.security.MessageDigest digest(String name) {
        try { return java.security.MessageDigest.getInstance(name); }
        catch (java.security.NoSuchAlgorithmException impossible) { throw new IllegalStateException(impossible); }
    }

    enum Storage { EMPTY, EXISTING }

    Storage startupStorage() {
        return privileged(check -> exclusive(() -> {
            requireHealthy();
            var paths = archive.inventory(maintenance.root, check);
            var known = new java.util.HashSet<>(paths);
            try (var roots = Files.list(maintenance.root)) {
                for (var root : (Iterable<Path>) roots::iterator) {
                    String name = root.getFileName().toString();
                    if (name.equals(".meyu-backup")) continue;
                    if (name.equals("derived") && !paths.isEmpty()) continue;
                    if (!DataBackupArchive.ROOTS.contains(name)) throw recoveryError();
                    if (Files.isDirectory(root, NOFOLLOW_LINKS)) {
                        try (var children = Files.list(root)) {
                            if (children.anyMatch(file -> !known.contains(name + "/" + file.getFileName()))) throw recoveryError();
                        }
                    }
                }
            }
            if (paths.isEmpty()) return Storage.EMPTY;
            archive.inspect(maintenance.root, paths, true, check);
            return Storage.EXISTING;
        }));
    }

    @FunctionalInterface interface RemoteArchive { void download(Path file, Duration timeout) throws IOException; }

    void restoreDeployment(long bytes, RemoteArchive remote) {
        if (bytes <= 0 || bytes > maxCompressed) throw DataBackupArchive.tooLarge();
        privileged(check -> exclusive(() -> {
            requireHealthy();
            if (!archive.inventory(maintenance.root, check).isEmpty()) throw recoveryError();
            requireSpace(maintenance.work, bytes);
            install(remote, check);
            return null;
        }));
    }

    /** Replaces everything with the demo's sample data. Classrooms may stay open, because their games are in memory. */
    void restoreSample(InputStream sample) {
        privileged(check -> exclusive(() -> {
            requireHealthy();
            if (imports.hasPendingImport()) throw new RoomError(CONFLICT, "BACKUP_ACTIVE_WORK");
            install((file, limit) -> Files.copy(sample, file), check);
            return null;
        }));
    }

    private void install(RemoteArchive source, Runnable check) throws IOException {
        Path dir = Files.createTempDirectory(maintenance.work, "preview-install-");
        try {
            Path file = dir.resolve("archive.zip");
            source.download(file, timeout);
            check.run();
            var manifest = archive.extract(file, Files.createDirectory(dir.resolve("data")), check);
            Files.delete(file);
            replace(ticket("install", dir, "archive.zip", manifest), check);
        } finally { cleanup(dir); }
    }

    Status status() {
        return privileged(check -> {
            if (maintenance.recoveryRequired()) return status(null, true);
            return exclusive(() -> {
                var counts = archive.inspect(maintenance.root, archive.inventory(maintenance.root, check), false, check);
                var database = DurableStorage.of(maintenance.root);
                if (database != null) {
                    var absent = database.absent();
                    counts = new DataBackupArchive.Counts(counts.curriculumCount(), counts.lessonCount(), counts.vocabularyCount(),
                        counts.imageCount() + absent.images(), counts.totalUncompressedBytes() + absent.bytes());
                }
                return status(counts, false);
            });
        });
    }

    /** With Supabase the disk only holds the images used so far, but a ZIP must contain all of them. */
    private void fetchImages() throws IOException {
        var database = DurableStorage.of(maintenance.root);
        if (database != null) database.fetchEverything();
    }

    /** Fills an empty Supabase project from the data already in this directory. */
    void publishLocalData() {
        privileged(check -> exclusive(() -> {
            requireHealthy();
            var paths = archive.inventory(maintenance.root, check);
            archive.inspect(maintenance.root, paths, true, check);
            DurableStorage.of(maintenance.root).replaceAll(paths);
            return null;
        }));
    }

    void loadFromDatabase() {
        privileged(check -> exclusive(() -> {
            loadLocked();
            return null;
        }));
    }

    private void loadLocked() throws IOException {
        try { DurableStorage.of(maintenance.root).load(); }
        catch (java.sql.SQLException failure) { throw new IOException("Supabase database unavailable"); }
        maintenance.rotateGeneration();
        invalidateCaches();
    }

    @Scheduled(fixedDelay = 2_000)
    void reloadIfChangedElsewhere() {
        var database = DurableStorage.of(maintenance.root);
        if (database == null || !database.stale()) return;
        try { loadFromDatabase(); }
        catch (RoomError retryLater) { LOG.warn("Meyu could not reload the Supabase data yet ({})", retryLater.code); }
    }

    private Status status(DataBackupArchive.Counts counts, boolean recovery) {
        return new Status(counts, lastPrepared, maxCompressed, maxUncompressed, maxEntries, timeout.toSeconds(), recovery);
    }

    Download prepareDownload(String owner) {
        return privileged(check -> {
            requireHealthy();
            if (download != null) {
                if (!download.owner().equals(owner)) throw busy();
                return downloadInfo(download);
            }
            fetchImages();
            return exclusive(() -> {
                Path directory = Files.createTempDirectory(maintenance.work, "download-");
                try {
                    Instant now = clock.instant();
                    String filename = NAME.format(now);
                    var manifest = archive.write(maintenance.root, directory.resolve(filename), version, now, check);
                    download = ticket(owner, directory, filename, manifest);
                    lastPrepared = now;
                    return downloadInfo(download);
                } finally {
                    if (download == null) cleanup(directory);
                }
            });
        });
    }

    void download(String owner, UUID token, DownloadStream response) {
        privileged(check -> {
            requireHealthy();
            var ticket = requireTicket(download, owner, token);
            download = null;
            Path file = ticket.path().resolve(ticket.filename());
            try (var input = Files.newInputStream(file, NOFOLLOW_LINKS)) {
                var output = response.open(ticket.filename(), Files.size(file));
                DataBackupArchive.transfer(input, output, maxCompressed, new byte[64 * 1024], check);
                output.flush();
            } finally {
                cleanup(ticket.path());
            }
            return null;
        });
    }

    Preview preview(String owner, String name, InputStream input, long length) {
        if (length > maxCompressed) throw DataBackupArchive.tooLarge();
        return privileged(check -> {
            requireHealthy();
            if (preview != null && !preview.owner().equals(owner)) throw busy();
            if (preview != null) cleanup(preview.path());
            preview = null;
            long available = Files.getFileStore(maintenance.work).getUsableSpace() - RESERVE;
            if (available <= 0 || length >= 0 && length > available) throw disk();
            Path dir = Files.createTempDirectory(maintenance.work, "preview-");
            try {
                Path upload = dir.resolve("upload.zip");
                try (var out = Files.newOutputStream(upload)) {
                    DataBackupArchive.transfer(input, out, Math.min(maxCompressed, available), new byte[64 * 1024], check);
                }
                Path stage = Files.createDirectory(dir.resolve("data"));
                var manifest = archive.extract(upload, stage, check);
                Files.delete(upload);
                preview = ticket(owner, dir, name, manifest);
                var warnings = new ArrayList<String>();
                if (!version.equals(manifest.applicationVersion()))
                    warnings.add("Bản sao lưu được tạo trên phiên bản Meyu khác. Định dạng vẫn tương thích.");
                if (!recordedSettings(stage).complete())
                    warnings.add("Bản sao lưu này thiếu một số cài đặt website. Meyu sẽ giữ cài đặt hiện tại cho phần còn thiếu.");
                if (!recordsPupils(manifest) && archive.inventory(maintenance.root, check).stream().anyMatch(path -> path.startsWith("pupils/")))
                    warnings.add("Bản sao lưu này chưa có hồ sơ của các bé. Meyu sẽ giữ hồ sơ và sao hiện tại.");
                return new Preview(preview.token(), name, manifest.createdAt(), manifest.applicationVersion(),
                    preview.expiresAt(), manifest.counts(), true, List.copyOf(warnings));
            } finally {
                if (preview == null) cleanup(dir);
            }
        });
    }

    void discard(String owner, UUID token) {
        privileged(check -> {
            var ticket = requireTicket(preview, owner, token);
            preview = null;
            cleanup(ticket.path());
            return null;
        });
    }

    Restored restore(String owner, UUID token) {
        return privileged(check -> {
            var ticket = requireTicket(preview, owner, token);
            requireHealthy();
            return exclusive(() -> {
                if (maintenance.deploymentLocked() || maintenance.shuttingDown()) throw busy();
                if (!ticket.generation().equals(maintenance.generation())) throw DataMaintenance.generationConflict();
                if (rooms.hasActiveClassroom() || imports.hasPendingImport()) throw new RoomError(CONFLICT, "BACKUP_ACTIVE_WORK");
                requireSpace(maintenance.work, 0);
                check.run();
                preview = null;
                try {
                    return replace(ticket, check);
                } finally {
                    cleanup(ticket.path());
                }
            });
        });
    }

    private WebsiteSettingsStore.Recorded recordedSettings(Path stage) throws IOException {
        Path file = stage.resolve("website-settings.json");
        if (Files.notExists(file, NOFOLLOW_LINKS)) return WebsiteSettingsStore.Recorded.NONE;
        var values = archive.read(file, tools.jackson.databind.JsonNode.class);
        var sound = values.path("sound");
        return new WebsiteSettingsStore.Recorded(true, values.hasNonNull("theme"),
            sound.hasNonNull("effects") && sound.hasNonNull("music") && sound.hasNonNull("rewardMotion"));
    }

    private static boolean recordsPupils(DataBackupArchive.Manifest manifest) {
        return manifest.files().stream().anyMatch(file -> file.path().startsWith("pupils/"));
    }

    /** A ZIP from before the children had profiles must not erase what they earned. Copies, so a rollback still finds the originals. */
    private static void keepPupils(Path previous, Path target, Runnable check) throws IOException {
        if (!Files.isDirectory(previous, NOFOLLOW_LINKS)) return;
        Files.createDirectories(target);
        try (var files = Files.list(previous)) {
            for (Path file : (Iterable<Path>) files::iterator) {
                check.run();
                if (file.getFileName().toString().endsWith(".json")) Files.copy(file, target.resolve(file.getFileName()));
            }
        }
    }

    private WebsiteSettings savedSettings() {
        if (Files.notExists(maintenance.root.resolve("website-settings.json"), NOFOLLOW_LINKS)) return null;
        try { return settings.get(); }
        catch (RoomError unreadable) { return null; } // Damaged settings must not block a restore.
    }

    private Restored replace(Ticket ticket, Runnable check) throws IOException {
        Path stage = ticket.path().resolve("data");
        var recorded = recordedSettings(stage);
        var previous = recorded.complete() ? null : savedSettings();
        var database = DurableStorage.of(maintenance.root);
        if (database != null) {
            if (previous != null && previous.branding().logoId() != null)
                DurableStorage.local(LessonImages.imagePath(maintenance.root.resolve("website-logos"), previous.branding().logoId()));
            database.replacing(true);
        }
        Path tx = Files.createDirectory(maintenance.transaction);
        try {
            Path old = Files.createDirectory(tx.resolve("old"));
            maintenance.rotateGeneration();
            for (String name : REPLACED) {
                check.run();
                moveIfPresent(maintenance.root.resolve(name), old.resolve(name));
            }
            Files.createFile(tx.resolve("installing"));
            for (String name : DataBackupArchive.ROOTS) {
                check.run();
                moveIfPresent(stage.resolve(name), maintenance.root.resolve(name));
            }
            if (!recordsPupils(ticket.manifest())) keepPupils(old.resolve("pupils"), maintenance.root.resolve("pupils"), check);
            archive.verifyInstalled(maintenance.root, ticket.manifest(), check);
            invalidateCaches();
            WebsiteSettings restored = previous == null ? settings.get()
                : settings.keepMissing(previous, old.resolve("website-logos"), recorded);
            check.run();
            // Last step that can fail: until here a rollback leaves both the disk and Supabase as they were.
            if (database != null) database.replaceAll(archive.inventory(maintenance.root, check));
            Files.createFile(tx.resolve("committed"));
            try { retireTransaction(); }
            catch (IOException failure) { throw recoveryError(); }
            return new Restored(ticket.manifest().counts(), restored, maintenance.generation());
        } catch (IOException | RuntimeException failure) {
            if (Files.exists(tx.resolve("committed"), NOFOLLOW_LINKS)) throw recoveryError();
            try {
                recoverLocked();
            } catch (IOException | RuntimeException rollback) {
                LOG.warn("Meyu could not roll back the restore ({})", rollback.getClass().getSimpleName());
                throw recoveryError();
            }
            throw new RoomError(INTERNAL_SERVER_ERROR, "BACKUP_ROLLED_BACK");
        } finally {
            if (database != null) database.replacing(false);
        }
    }

    Recovery recover() {
        return privileged(check -> exclusive(() -> {
            if (maintenance.deploymentLocked() || maintenance.shuttingDown()) throw busy();
            if (!maintenance.recoveryRequired()) return new Recovery(null);
            try {
                maintenance.rotateGeneration();
                return new Recovery(recoverLocked());
            } catch (IOException | RuntimeException failure) {
                var error = recoveryError();
                error.initCause(failure);
                throw error;
            }
        }));
    }

    // The markers describe which renames can be repeated after an interruption.
    private boolean recoverLocked() throws IOException {
        Path tx = maintenance.transaction;
        if (!Files.isDirectory(tx, NOFOLLOW_LINKS)) throw recoveryError();
        boolean committed = Files.exists(tx.resolve("committed"), NOFOLLOW_LINKS);
        if (!committed) {
            if (Files.exists(tx.resolve("installing"), NOFOLLOW_LINKS) && Files.notExists(tx.resolve("returning"), NOFOLLOW_LINKS)) {
                Path removed = Files.createDirectories(tx.resolve("removed"));
                for (String name : REPLACED) moveIfPresent(maintenance.root.resolve(name), removed.resolve(name));
                Files.createFile(tx.resolve("returning"));
            }
            for (String name : REPLACED) moveIfPresent(tx.resolve("old").resolve(name), maintenance.root.resolve(name));
        }
        invalidateCaches();
        retireTransaction();
        return committed;
    }

    private void retireTransaction() throws IOException {
        Path discard = maintenance.work.resolve("discarded-" + UUID.randomUUID());
        move(maintenance.transaction, discard);
        cleanup(discard);
    }

    private void invalidateCaches() {
        settings.invalidate();
        images.invalidateAnalysis();
        pupils.invalidate();
    }

    private static List<String> replacementRoots() {
        var roots = new ArrayList<>(DataBackupArchive.ROOTS);
        roots.add("derived");
        return List.copyOf(roots);
    }

    private static void moveIfPresent(Path source, Path target) throws IOException {
        if (!Files.notExists(source, NOFOLLOW_LINKS)) move(source, target);
    }

    private static void move(Path source, Path target) throws IOException {
        if (!Files.notExists(target, NOFOLLOW_LINKS)) throw new IOException("Restore destination occupied");
        try { Files.move(source, target, StandardCopyOption.ATOMIC_MOVE); }
        catch (AtomicMoveNotSupportedException unavailable) { Files.move(source, target); }
    }

    static void requireSpace(Path path, long bytes) throws IOException {
        if (bytes > Files.getFileStore(path).getUsableSpace() - RESERVE) throw disk();
    }

    static void cleanup(Path root) {
        try {
            if (Files.notExists(root, NOFOLLOW_LINKS)) return;
            Files.walkFileTree(root, new java.nio.file.SimpleFileVisitor<Path>() {
                @Override public java.nio.file.FileVisitResult visitFile(Path file, java.nio.file.attribute.BasicFileAttributes attrs)
                        throws IOException {
                    Files.deleteIfExists(file);
                    return java.nio.file.FileVisitResult.CONTINUE;
                }

                @Override public java.nio.file.FileVisitResult postVisitDirectory(Path dir, IOException failure) throws IOException {
                    if (failure != null) throw failure;
                    Files.deleteIfExists(dir);
                    return java.nio.file.FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException | java.io.UncheckedIOException failure) {
            LOG.warn("A temporary Meyu backup resource could not be removed");
        }
    }

    private Ticket ticket(String owner, Path directory, String name, DataBackupArchive.Manifest manifest) {
        return new Ticket(owner, UUID.randomUUID(), directory, name, clock.instant().plus(TICKET_LIFETIME), manifest,
            maintenance.generation());
    }

    private static Download downloadInfo(Ticket ticket) {
        return new Download(ticket.token(), ticket.filename(), ticket.expiresAt());
    }

    private static Ticket requireTicket(Ticket ticket, String owner, UUID token) {
        if (ticket == null || !ticket.owner().equals(owner) || !ticket.token().equals(token))
            throw new RoomError(NOT_FOUND, "BACKUP_TICKET");
        return ticket;
    }

    private void requireHealthy() {
        if (maintenance.recoveryRequired()) throw recoveryError();
    }

    private <T> T privileged(Work<T> work) {
        if (!operation.tryLock()) throw busy();
        long start = System.nanoTime();
        try {
            Files.createDirectories(maintenance.root);
            if (Files.notExists(maintenance.work, NOFOLLOW_LINKS)) Files.createDirectory(maintenance.work);
            if (!Files.isDirectory(maintenance.work, NOFOLLOW_LINKS)) throw recoveryError();
            expireTickets();
            return work.run(() -> {
                if (System.nanoTime() - start > timeout.toNanos())
                    throw new RoomError(SERVICE_UNAVAILABLE, "BACKUP_TIMEOUT");
            });
        } catch (IOException | java.io.UncheckedIOException failure) {
            throw new RoomError(INTERNAL_SERVER_ERROR, "BACKUP_IO");
        } finally {
            operation.unlock();
        }
    }

    @FunctionalInterface private interface StorageWork<T> { T run() throws IOException; }

    private <T> T exclusive(StorageWork<T> work) throws IOException {
        return exclusive(0, work);
    }

    private <T> T exclusive(long deadline, StorageWork<T> work) throws IOException {
        var write = maintenance.lock.writeLock();
        try {
            if (deadline == 0) {
                if (!write.tryLock()) throw busy();
            } else {
                checkShutdownDeadline(deadline);
                if (!write.tryLock(Math.max(0, deadline - System.nanoTime()), java.util.concurrent.TimeUnit.NANOSECONDS))
                    throw new GoogleDriveBackupClient.Failure("CLOUD_BACKUP_TIMEOUT");
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new GoogleDriveBackupClient.Failure("CLOUD_BACKUP_TIMEOUT");
        }
        try { return work.run(); }
        finally { write.unlock(); }
    }

    static void checkShutdownDeadline(long deadline) {
        if (Thread.currentThread().isInterrupted() || System.nanoTime() >= deadline)
            throw new GoogleDriveBackupClient.Failure("CLOUD_BACKUP_TIMEOUT");
    }

    private void expireTickets() {
        Instant now = clock.instant();
        if (download != null && !now.isBefore(download.expiresAt())) {
            cleanup(download.path());
            download = null;
        }
        if (preview != null && !now.isBefore(preview.expiresAt())) {
            cleanup(preview.path());
            preview = null;
        }
    }

    @Scheduled(fixedDelay = 60_000)
    void expire() {
        if (!operation.tryLock()) return;
        try {
            expireTickets();
            if (!Files.isDirectory(maintenance.work, NOFOLLOW_LINKS)) return;
            Instant stale = clock.instant().minus(TICKET_LIFETIME.plus(timeout));
            try (var paths = Files.list(maintenance.work)) {
                for (var path : (Iterable<Path>) paths::iterator) {
                    String name = path.getFileName().toString();
                    if ((name.startsWith("preview-") || name.startsWith("download-") || name.startsWith("discarded-")
                        || name.startsWith("cloud-") && !path.equals(cloudLease.get()))
                        && !path.equals(preview == null ? null : preview.path()) && !path.equals(download == null ? null : download.path())
                        && Files.getLastModifiedTime(path, NOFOLLOW_LINKS).toInstant().isBefore(stale)) cleanup(path);
                }
            } catch (IOException | java.io.UncheckedIOException failure) {
                LOG.warn("Temporary Meyu backup resources could not be checked");
            }
        } finally {
            operation.unlock();
        }
    }

    private static RoomError busy() { return new RoomError(CONFLICT, "BACKUP_BUSY"); }
    private static RoomError disk() { return new RoomError(INSUFFICIENT_STORAGE, "BACKUP_DISK"); }
    private static RoomError recoveryError() { return new RoomError(SERVICE_UNAVAILABLE, "BACKUP_RECOVERY_REQUIRED"); }
}
