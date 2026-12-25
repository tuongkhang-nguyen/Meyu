package com.littleenglishquest;

import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.nio.file.Files;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
final class CloudBackupService {
    enum State { DISABLED, NOT_CONFIGURED, READY, PREPARING, UPLOADING, VERIFYING, SUCCESS, FAILED, AUTH_REQUIRED }
    enum Connection { UNCHECKED, CHECKING, CONNECTED, FAILED, AUTH_REQUIRED }
    record Result(UUID backupId, String filename, long bytes, String sha256,
                  @JsonFormat(shape = JsonFormat.Shape.STRING) Instant snapshotAt,
                  @JsonFormat(shape = JsonFormat.Shape.STRING) Instant verifiedAt) {}
    record Status(State configuration, Connection connection, State state, String error, boolean busy, String generation,
                  Long totalBytes, Long uploadedBytes, Result lastSuccess, GoogleDriveBackupClient.Quota quota,
                  boolean quotaStale, List<GoogleDriveBackupClient.Backup> history, int retentionCount,
                  GoogleDriveBackupClient.DeleteMode retentionMode, String managementError, String managementMessage,
                  @JsonFormat(shape = JsonFormat.Shape.STRING) Instant restoredFrom) {}

    private final boolean enabled;
    private final DataBackupService backups;
    private final DataMaintenance maintenance;
    private final GoogleDriveBackupClient drive;
    private final Clock clock;
    private final ThreadPoolExecutor worker = new ThreadPoolExecutor(1, 1, 0L, TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(1), work -> {
            var thread = new Thread(work, "meyu-drive-backup");
            thread.setDaemon(true);
            return thread;
        });
    private Connection connection = Connection.UNCHECKED;
    private State state = State.READY;
    private String error;
    private Long totalBytes;
    private Long uploadedBytes;
    private Result lastSuccess;
    private String lastSuccessFileId;
    private boolean managing;
    private GoogleDriveBackupClient.Quota quota;
    private boolean quotaStale;
    private List<GoogleDriveBackupClient.Backup> history;
    private GoogleDriveBackupClient.DeleteMode retentionMode = GoogleDriveBackupClient.DeleteMode.TRASH;
    private String managementError;
    private String managementMessage;

    CloudBackupService(@Value("${quest.cloud-backup.enabled:false}") boolean enabled, DataBackupService backups,
                       DataMaintenance maintenance, GoogleDriveBackupClient drive, Clock clock) {
        this.enabled = enabled;
        this.backups = backups;
        this.maintenance = maintenance;
        this.drive = drive;
        this.clock = clock;
    }

    synchronized Status status() {
        State config = configuration();
        return new Status(config, connection, config == State.READY ? state : config, error, busy(),
            maintenance.generation(), totalBytes, uploadedBytes, lastSuccess, quota, quotaStale, history,
            0, retentionMode, managementError, managementMessage, maintenance.restoredFrom());
    }

    synchronized Status refresh() {
        return manage(parent -> {});
    }

    synchronized Status delete(String id, GoogleDriveBackupClient.DeleteMode mode, boolean confirmed) {
        requireConfirmation(mode, confirmed);
        return manage(parent -> {
            drive.deleteBackup(parent, id, mode);
            synchronized (this) {
                if (history != null) history = history.stream().filter(item -> !item.id().equals(id)).toList();
                if (id.equals(lastSuccessFileId)) {
                    lastSuccess = null;
                    lastSuccessFileId = null;
                }
                managementMessage = "CLOUD_BACKUP_DELETED_" + mode.name();
            }
        });
    }

    synchronized Status retention(GoogleDriveBackupClient.DeleteMode mode, boolean confirmed) {
        requireConfirmation(mode, confirmed);
        return manage(parent -> {
            drive.saveRetentionMode(parent, mode);
            synchronized (this) {
                retentionMode = mode;
                managementMessage = "CLOUD_BACKUP_RETENTION_SAVED";
            }
        });
    }

    private static void requireConfirmation(GoogleDriveBackupClient.DeleteMode mode, boolean confirmed) {
        if (mode == null || mode == GoogleDriveBackupClient.DeleteMode.PERMANENT && !confirmed)
            throw new RoomError(org.springframework.http.HttpStatus.BAD_REQUEST, "CLOUD_BACKUP_DELETE_CONFIRM");
    }

    // The shared worker serializes list mutations with upload. Future cloud transfers must use it too.
    private Status manage(java.util.function.Consumer<String> operation) {
        requireIdle();
        managing = true;
        managementError = null;
        managementMessage = null;
        worker.execute(() -> {
            try {
                String parent = drive.checkFolder();
                operation.accept(parent);
                refreshDetails(parent);
                synchronized (this) { connection = Connection.CONNECTED; }
            } catch (RuntimeException failure) {
                managementFailure(failure);
            } finally {
                synchronized (this) { managing = false; }
            }
        });
        return status();
    }

    synchronized Status checkConnection() {
        requireIdle();
        connection = Connection.CHECKING;
        error = null;
        managementError = null;
        managementMessage = null;
        worker.execute(this::connect);
        return status();
    }

    synchronized Status start(String generation) {
        requireIdle();
        if (!maintenance.generation().equals(generation)) throw DataMaintenance.generationConflict();
        state = State.PREPARING;
        error = null;
        managementError = null;
        managementMessage = null;
        totalBytes = uploadedBytes = null;
        worker.execute(() -> backup(generation));
        return status();
    }

    private State configuration() {
        return !enabled ? State.DISABLED : drive.configured() ? State.READY : State.NOT_CONFIGURED;
    }

    private boolean busy() {
        return managing || connection == Connection.CHECKING || state == State.PREPARING || state == State.UPLOADING || state == State.VERIFYING;
    }

    private void requireIdle() {
        State config = configuration();
        if (config != State.READY) throw new RoomError(org.springframework.http.HttpStatus.CONFLICT, "CLOUD_BACKUP_" + config.name());
        if (busy()) throw new RoomError(org.springframework.http.HttpStatus.CONFLICT, "CLOUD_BACKUP_BUSY");
    }

    private void connect() {
        try {
            refreshDetails(drive.checkFolder());
            synchronized (this) {
                connection = Connection.CONNECTED;
                if (state == State.AUTH_REQUIRED || state == State.FAILED) state = State.READY;
            }
        } catch (RuntimeException failure) {
            fail(failureCode(failure), true);
        }
    }

    private void backup(String generation) {
        try {
            Result result;
            String uploadedId;
            try (var snapshot = backups.prepareCloudSnapshot(generation)) {
                long size = Files.size(snapshot.path());
                var archive = new GoogleDriveBackupClient.Archive(UUID.randomUUID(), snapshot, size, snapshot.sha256(), snapshot.md5());
                String parent = drive.checkFolder();
                var available = refreshQuota();
                if (available != null && size > available) throw new GoogleDriveBackupClient.Failure("CLOUD_BACKUP_QUOTA");
                synchronized (this) {
                    connection = Connection.CONNECTED;
                    state = State.UPLOADING;
                    totalBytes = size;
                    uploadedBytes = 0L;
                }
                uploadedId = drive.upload(archive, parent, this::progress, this::verifying);
                result = new Result(archive.backupId(), snapshot.filename(), size, snapshot.sha256(), snapshot.manifest().createdAt(), clock.instant());
                refreshDetails(parent);
            }
            synchronized (this) {
                uploadedBytes = result.bytes();
                lastSuccess = result;
                lastSuccessFileId = uploadedId;
                state = State.SUCCESS;
            }
        } catch (IOException | RuntimeException failure) {
            fail(failureCode(failure), false);
        }
    }

    private Long refreshQuota() {
        try {
            var next = drive.quota();
            synchronized (this) {
                boolean unavailable = next.usage() == null && next.usageInDrive() == null && next.usageInDriveTrash() == null;
                quotaStale = unavailable && quota != null;
                if (!quotaStale) quota = next;
            }
            return next.available();
        } catch (GoogleDriveBackupClient.Failure failure) {
            synchronized (this) { quotaStale = quota != null; }
            return null;
        }
    }

    private void refreshDetails(String parent) {
        refreshQuota();
        try {
            var items = drive.history(parent);
            synchronized (this) { history = items; }
        } catch (RuntimeException failure) { managementFailure(failure); }
        try {
            var mode = drive.retentionMode(parent);
            synchronized (this) { retentionMode = mode; }
        } catch (RuntimeException failure) { managementFailure(failure); }
    }

    private synchronized void managementFailure(RuntimeException failure) {
        managementError = failureCode(failure);
    }

    private synchronized void progress(long bytes) { uploadedBytes = bytes; }
    private synchronized void verifying() { state = State.VERIFYING; }

    private synchronized void fail(String code, boolean checking) {
        boolean auth = code.equals("CLOUD_BACKUP_AUTH");
        if (auth || checking || code.equals("CLOUD_BACKUP_FOLDER") || code.equals("CLOUD_BACKUP_PERMISSION"))
            connection = auth ? Connection.AUTH_REQUIRED : Connection.FAILED;
        error = code;
        state = auth ? State.AUTH_REQUIRED : State.FAILED;
    }

    static String failureCode(Exception failure) {
        if (failure instanceof GoogleDriveBackupClient.Failure driveFailure) return driveFailure.code;
        if (failure instanceof RoomError roomFailure) return roomFailure.code;
        return "BACKUP_IO";
    }

    /** Waits between attempts of one pre-deploy Drive step, on top of the client's own sub-second retries. */
    List<java.time.Duration> handoffWaits = List.of(java.time.Duration.ofSeconds(5), java.time.Duration.ofSeconds(15),
        java.time.Duration.ofSeconds(30), java.time.Duration.ofSeconds(60));
    private static final java.time.Duration HANDOFF_RETRY_LIMIT = java.time.Duration.ofMinutes(8);

    private interface DriveStep<T> { T run() throws IOException; }

    private <T> T patiently(long started, DriveStep<T> step) throws IOException {
        for (int attempt = 0; ; attempt++) {
            try { return step.run(); }
            catch (GoogleDriveBackupClient.Failure failure) {
                if (!failure.temporary || attempt >= handoffWaits.size() || maintenance.shuttingDown()
                    || System.nanoTime() - started > HANDOFF_RETRY_LIMIT.toNanos()) throw failure;
                try { Thread.sleep(handoffWaits.get(attempt)); }
                catch (InterruptedException stopped) {
                    Thread.currentThread().interrupt();
                    throw failure;
                }
            }
        }
    }

    GoogleDriveBackupClient.DeploymentArchive prepareDeployment(String target, String source) throws IOException {
        synchronized (this) {
            requireIdle();
            managing = true;
        }
        try (var snapshot = backups.prepareCloudSnapshot(maintenance.generation(), true)) {
            if (snapshot.manifest().fileCount() == 0)
                throw new RoomError(org.springframework.http.HttpStatus.CONFLICT, "DEPLOYMENT_EMPTY_SOURCE");
            long size = Files.size(snapshot.path());
            long started = System.nanoTime();
            final String parent;
            try {
                parent = patiently(started, () -> drive.systemFolder(true));
                for (var item : patiently(started, () -> drive.deploymentHistory(parent))) {
                    if ("READY".equals(item.state()) || item.target().equals(target) && !"UPLOADING".equals(item.state()))
                        throw new RoomError(org.springframework.http.HttpStatus.CONFLICT, "DEPLOYMENT_ARCHIVE_PENDING");
                }
                var available = patiently(started, drive::quota).available();
                if (available != null && size > available) throw new GoogleDriveBackupClient.Failure("CLOUD_BACKUP_QUOTA");
            } catch (GoogleDriveBackupClient.Failure failure) {
                // No archive was sent, so the outcome is certain and the caller can lift the write lock.
                throw new RoomError(org.springframework.http.HttpStatus.BAD_GATEWAY, failure.code);
            }
            var archive = new GoogleDriveBackupClient.Archive(UUID.randomUUID(), snapshot, size, snapshot.sha256(), snapshot.md5());
            var uploaded = patiently(started, () -> drive.uploadDeployment(archive, parent, source, target));
            return patiently(started, () -> drive.publishDeployment(parent, uploaded));
        } finally {
            synchronized (this) { managing = false; }
        }
    }

    synchronized java.util.concurrent.Future<?> submitShutdownBackup(Runnable operation) {
        requireIdle();
        managing = true;
        return worker.submit(() -> {
            try { operation.run(); }
            finally { synchronized (this) { managing = false; } }
        });
    }

    GoogleDriveBackupClient.ShutdownArchive saveShutdownBackup(DeploymentBackup.ShutdownIdentity identity,
            String operation, long deadline, java.util.function.LongConsumer uploading) throws IOException {
        drive.beginShutdownDeadline(deadline);
        try {
            String parent = drive.systemFolder(false);
            if (parent == null || !identity.owner().equals(drive.shutdownOwner(parent, identity.service()))
                || drive.deploymentHistory(parent).stream().anyMatch(item -> item.source().equals(identity.commit())
                    && java.util.Set.of("READY", "RECOVERED").contains(item.state())))
                throw new RoomError(org.springframework.http.HttpStatus.CONFLICT, "SHUTDOWN_DEPLOYMENT_HANDOFF");
            GoogleDriveBackupClient.ShutdownArchive uploaded;
            try (var snapshot = backups.prepareShutdownSnapshot(deadline)) {
                if (snapshot.manifest().fileCount() == 0)
                    throw new RoomError(org.springframework.http.HttpStatus.CONFLICT, "SHUTDOWN_EMPTY_SOURCE");
                long size = Files.size(snapshot.path());
                var available = drive.quota().available();
                if (available != null && size > available) throw new GoogleDriveBackupClient.Failure("CLOUD_BACKUP_QUOTA");
                var archive = new GoogleDriveBackupClient.Archive(UUID.randomUUID(), snapshot, size, snapshot.sha256(), snapshot.md5());
                uploaded = drive.uploadShutdown(archive, parent, identity.service(), identity.commit(), identity.owner(),
                    operation, () -> uploading.accept(size));
            }
            DataBackupService.checkShutdownDeadline(deadline);
            return drive.publishShutdown(parent, uploaded);
        } finally { drive.endShutdownDeadline(); }
    }

    @PreDestroy
    void shutdown() {
        worker.shutdownNow();
        try { worker.awaitTermination(5, TimeUnit.SECONDS); }
        catch (InterruptedException failure) { Thread.currentThread().interrupt(); }
    }
}
