package com.littleenglishquest;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;
import static org.springframework.http.HttpStatus.*;

import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;

@Service
final class DeploymentBackup implements ApplicationRunner {
    private static final org.slf4j.Logger LOG = LoggerFactory.getLogger(DeploymentBackup.class);

    record Job(String state, String operationId, String target, String backupId, String fileId, String error) {}
    record Recovery(String state, String commit, String operationId, String backupId, String fileId) {}
    record ShutdownIdentity(String service, String commit, GoogleDriveBackupClient.ShutdownOwner owner) {}

    private final DataMaintenance storage;
    private final DataBackupService backups;
    private final CloudBackupService cloud;
    private final GoogleDriveBackupClient drive;
    private DurableStorage database;
    private final boolean enabled;
    private final boolean recoveryEnabled;
    private final boolean renderProduction;
    private final String commit;
    private final String renderService;
    private final boolean shutdownBackups;
    private final String bootId = UUID.randomUUID().toString();
    private final java.util.concurrent.ExecutorService worker = Executors.newSingleThreadExecutor(task -> {
        var thread = new Thread(task, "meyu-deployment-backup");
        thread.setDaemon(true);
        return thread;
    });
    private volatile Job job;
    private volatile Recovery recovery;
    private volatile ShutdownIdentity shutdownIdentity;

    DeploymentBackup(DataMaintenance storage, DataBackupService backups, CloudBackupService cloud, GoogleDriveBackupClient drive,
            @Value("${QUEST_DEPLOYMENT_BACKUP:false}") boolean enabled,
            @Value("${QUEST_DEPLOYMENT_RECOVERY:false}") boolean recoveryEnabled,
            @Value("${RENDER_GIT_COMMIT:}") String commit, Environment environment) {
        this.storage = storage;
        this.backups = backups;
        this.cloud = cloud;
        this.drive = drive;
        this.enabled = enabled;
        this.recoveryEnabled = recoveryEnabled;
        this.commit = commit;
        this.renderService = environment.getProperty("RENDER_SERVICE_ID", "");
        this.shutdownBackups = environment.getProperty("QUEST_SHUTDOWN_BACKUP_ENABLED", Boolean.class, false);
        this.renderProduction = environment.getProperty("RENDER", Boolean.class, false)
            && environment.acceptsProfiles(Profiles.of("production"))
            && !environment.getProperty("quest.local-development", Boolean.class, false);
        recovery = new Recovery(recoveryEnabled ? "PENDING" : "DISABLED", commit, null, null, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    void useDatabase(DurableStorage storage) { database = storage.active() ? storage : null; }

    synchronized Job prepare(String target) {
        if (!enabled || !renderProduction || !storage.startupReady() || storage.shuttingDown() || !GoogleDriveBackupClient.gitSha(commit))
            throw new RoomError(SERVICE_UNAVAILABLE, "DEPLOYMENT_NOT_READY");
        if (!GoogleDriveBackupClient.gitSha(target) || commit.equals(target)) throw new RoomError(BAD_REQUEST, "DEPLOYMENT_TARGET");
        if (job != null && job.target().equals(target) && !"FAILED".equals(job.state())) return job;
        if (storage.deploymentLocked() || job != null && "PREPARING".equals(job.state()))
            throw new RoomError(CONFLICT, "DEPLOYMENT_WRITE_LOCKED");
        job = new Job("PREPARING", target, target, null, null, null);
        worker.execute(() -> prepareSnapshot(target));
        return job;
    }

    private void prepareSnapshot(String target) {
        boolean frozen = false;
        try {
            var write = storage.lock.writeLock();
            if (!write.tryLock(30, TimeUnit.SECONDS)) throw new RoomError(CONFLICT, "BACKUP_BUSY");
            try {
                Files.createDirectories(storage.work);
                if (!Files.isDirectory(storage.work, NOFOLLOW_LINKS) || storage.deploymentLocked() || storage.shuttingDown())
                    throw new RoomError(CONFLICT, "DEPLOYMENT_WRITE_LOCKED");
                Files.writeString(storage.deploymentBarrier, target, java.nio.file.StandardOpenOption.CREATE_NEW);
                frozen = true;
            } finally { write.unlock(); }
            var backup = cloud.prepareDeployment(target, commit);
            job = new Job("VERIFIED", target, target, backup.backupId(), backup.fileId(), null);
        } catch (Exception failure) {
            // A failed request has not issued a deploy. On uncertain Drive acknowledgement keep the freeze until inspected.
            if (frozen && !uncertain(failure)) {
                try { Files.delete(storage.deploymentBarrier); }
                catch (IOException cleanup) { LOG.warn("Could not clear the deployment write barrier"); }
            }
            if (failure instanceof InterruptedException) Thread.currentThread().interrupt();
            String error = CloudBackupService.failureCode(failure);
            job = new Job("FAILED", target, target, null, null, error);
            LOG.warn("Pre-deploy backup {} failed ({})", target, error);
        }
    }

    private static boolean uncertain(Exception failure) {
        return failure instanceof IOException || failure instanceof InterruptedException
            || failure instanceof GoogleDriveBackupClient.Failure driveFailure
                && !java.util.Set.of("CLOUD_BACKUP_QUOTA", "CLOUD_BACKUP_AUTH", "CLOUD_BACKUP_NOT_CONFIGURED",
                    "CLOUD_BACKUP_PERMISSION", "CLOUD_BACKUP_FOLDER").contains(driveFailure.code);
    }

    Job status(String target) throws IOException {
        if (!GoogleDriveBackupClient.gitSha(target)) throw new RoomError(BAD_REQUEST, "DEPLOYMENT_TARGET");
        var current = job;
        if (current != null && current.target().equals(target)) return current;
        if (storage.deploymentLocked() && Files.readString(storage.deploymentBarrier).equals(target)) {
            String parent = drive.systemFolder(false);
            var item = matching(parent, target);
            if (item != null && item.source().equals(commit) && item.state().equals("READY"))
                return new Job("VERIFIED", target, target, item.backupId(), item.fileId(), null);
            return new Job("BLOCKED", target, target, null, null, "DEPLOYMENT_REVIEW_REQUIRED");
        }
        throw new RoomError(NOT_FOUND, "DEPLOYMENT_UNKNOWN");
    }

    synchronized void release(String target, boolean confirmedInactive) throws IOException {
        if (!confirmedInactive || !GoogleDriveBackupClient.gitSha(target) || !storage.deploymentLocked()
            || !Files.readString(storage.deploymentBarrier).equals(target)
            || job != null && job.state().equals("PREPARING")) throw new RoomError(CONFLICT, "DEPLOYMENT_RELEASE_DENIED");
        String parent = drive.systemFolder(false);
        var backup = matching(parent, target);
        if (backup == null && job != null && "VERIFIED".equals(job.state()))
            throw new RoomError(CONFLICT, "DEPLOYMENT_RELEASE_DENIED");
        if (backup != null) {
            if (!backup.source().equals(commit))
                throw new RoomError(CONFLICT, "DEPLOYMENT_RELEASE_DENIED");
            if (!backup.state().equals("ABORTED")) drive.markDeployment(parent, backup, "ABORTED");
        }
        Files.deleteIfExists(storage.work.resolve("deployment-dispatched"));
        Files.delete(storage.deploymentBarrier);
        job = null;
    }

    synchronized void claimDispatch(String target) throws IOException {
        var verified = status(target);
        if (!"VERIFIED".equals(verified.state()) || !storage.deploymentLocked())
            throw new RoomError(CONFLICT, "DEPLOYMENT_DISPATCH_DENIED");
        var archive = matching(drive.systemFolder(false), target);
        if (archive == null || !"READY".equals(archive.state()) || !commit.equals(archive.source())
            || !verified.fileId().equals(archive.fileId()) || !verified.backupId().equals(archive.backupId()))
            throw new RoomError(CONFLICT, "DEPLOYMENT_DISPATCH_DENIED");
        try {
            Files.writeString(storage.work.resolve("deployment-dispatched"), target, java.nio.file.StandardOpenOption.CREATE_NEW);
        } catch (java.nio.file.FileAlreadyExistsException claimed) {
            throw new RoomError(CONFLICT, "DEPLOYMENT_ALREADY_DISPATCHED");
        }
    }

    Recovery recovery() { return recovery; }
    ShutdownIdentity shutdownIdentity() { return shutdownIdentity; }
    /** With Supabase every change is already saved, so a shutdown has nothing left to copy. */
    boolean canTrackShutdown() { return database == null && shutdownBackups && renderProduction && renderService.matches("srv-[A-Za-z0-9-]{1,60}"); }

    @Override public void run(ApplicationArguments arguments) {
        if (database != null) {
            worker.execute(this::startWithDatabase);
            return;
        }
        if (!recoveryEnabled && !canTrackShutdown()) return;
        try {
            if (!renderProduction || !GoogleDriveBackupClient.gitSha(commit))
                throw new RoomError(SERVICE_UNAVAILABLE, "DEPLOYMENT_RECOVERY_CONFIG");
            if (recoveryEnabled) recover();
            else if (!storage.deploymentLocked() && backups.startupStorage() == DataBackupService.Storage.EXISTING)
                registerExistingShutdownOwner();
            storage.startupCompleted();
        } catch (Exception failure) {
            if (recoveryEnabled) recovery = new Recovery("FAILED", commit, commit, null, null);
            LOG.error("STARTUP_RECOVERY_FAILED commit={} reason={}", commit, CloudBackupService.failureCode(failure));
        }
    }

    /** The site stays closed while Supabase is unreachable. Serving an empty or old copy could lose edits. */
    private void startWithDatabase() {
        for (int attempt = 0; !storage.shuttingDown(); attempt++) {
            try {
                openDatabase();
                storage.startupCompleted();
                acknowledgeHandoff();
                return;
            } catch (Exception failure) {
                String reason = failure instanceof RoomError || failure instanceof GoogleDriveBackupClient.Failure
                    ? CloudBackupService.failureCode(failure) : failure.getClass().getSimpleName() + ": " + failure.getMessage();
                LOG.error("STARTUP_DATABASE_FAILED attempt={} reason={}", attempt + 1, reason);
                try { TimeUnit.SECONDS.sleep(Math.min(60, 5L << Math.min(attempt, 4))); }
                catch (InterruptedException stopped) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
        }
    }

    private void openDatabase() throws Exception {
        database.connect();
        boolean handoff = recoveryEnabled && renderProduction && GoogleDriveBackupClient.gitSha(commit);
        String served = database.productionCommit();
        // Once this commit has served from the database, a leftover ZIP can only be older than the database.
        if (handoff && !commit.equals(served)) {
            var backup = matching(drive.systemFolder(false), commit);
            // The outgoing server kept its data elsewhere, so the backup taken while it was locked is newer.
            if (backup != null && backup.state().equals("READY") && !backup.source().equals(served)) {
                recover();
                if (!"RESTORED".equals(recovery.state())) throw new RoomError(SERVICE_UNAVAILABLE, "DEPLOYMENT_RECOVERY_CONFIG");
                database.claimProduction(commit);
                return;
            }
            if (database.empty()) throw new RoomError(SERVICE_UNAVAILABLE, "DATABASE_EMPTY");
        }
        if (database.empty() && backups.startupStorage() == DataBackupService.Storage.EXISTING) backups.publishLocalData();
        else backups.loadFromDatabase();
        if (handoff && !database.empty()) database.claimProduction(commit);
    }

    /** Marks the pre-deploy ZIP as used. It is only an extra copy here, so Drive problems do not close the site. */
    private void acknowledgeHandoff() {
        if (!recoveryEnabled || !renderProduction || "RESTORED".equals(recovery.state())) return;
        try {
            String parent = drive.systemFolder(false);
            var backup = matching(parent, commit);
            if (backup != null && backup.state().equals("READY")) backup = drive.markDeployment(parent, backup, "RECOVERED");
            recovery = new Recovery("DATABASE", commit, commit, backup == null ? null : backup.backupId(), backup == null ? null : backup.fileId());
            if (backup != null) pruneDeployments(parent, backup);
        } catch (RuntimeException failure) {
            recovery = new Recovery("DATABASE", commit, commit, null, null);
            LOG.warn("Pre-deploy backup could not be marked as used ({})", CloudBackupService.failureCode(failure));
        }
    }

    private void recover() throws IOException {
        var state = backups.startupStorage();
        var receipt = storage.work.resolve("deployment-receipt");
        if (state == DataBackupService.Storage.EXISTING && !Files.exists(receipt, NOFOLLOW_LINKS)) {
            recovery = new Recovery("EXISTING", commit, null, null, null);
            registerExistingShutdownOwner();
            return;
        }
        // Older receipts are expected on a filesystem reused across deployments.
        List<String> saved = Files.exists(receipt, NOFOLLOW_LINKS) ? Files.readAllLines(receipt) : List.of();
        if (state == DataBackupService.Storage.EMPTY && Files.exists(receipt, NOFOLLOW_LINKS))
            throw new RoomError(SERVICE_UNAVAILABLE, "DEPLOYMENT_RECEIPT_MISMATCH");
        boolean installedHere = saved.size() == 3 && saved.getFirst().equals(commit);
        if (state == DataBackupService.Storage.EXISTING && !installedHere) {
            recovery = new Recovery("EXISTING", commit, null, null, null);
            registerExistingShutdownOwner();
            return;
        }
        String parent = drive.systemFolder(false);
        var backup = matching(parent, commit);
        if (state == DataBackupService.Storage.EMPTY && (backup == null || !backup.state().equals("READY"))) {
            if (storage.deploymentLocked())
                throw new RoomError(SERVICE_UNAVAILABLE, "DEPLOYMENT_ARCHIVE_NOT_ARMED");
            recoverShutdown(parent, backup);
            return;
        }
        if (backup == null) throw new RoomError(SERVICE_UNAVAILABLE, "DEPLOYMENT_ARCHIVE_MISSING");
        if (installedHere) {
            if (!saved.get(1).equals(backup.backupId()) || !saved.get(2).equals(backup.fileId())
                || !java.util.Set.of("READY", "RECOVERED").contains(backup.state()))
                throw new RoomError(SERVICE_UNAVAILABLE, "DEPLOYMENT_RECEIPT_MISMATCH");
        } else {
            if (!saved.isEmpty() || storage.deploymentLocked() || !backup.state().equals("READY"))
                throw new RoomError(SERVICE_UNAVAILABLE, "DEPLOYMENT_ARCHIVE_NOT_ARMED");
            backups.restoreDeployment(backup.bytes(), (file, timeout) -> drive.downloadDeployment(backup, file, timeout));
            var temporary = storage.work.resolve("receipt-" + UUID.randomUUID());
            try {
                Files.write(temporary, List.of(commit, backup.backupId(), backup.fileId()));
                Files.move(temporary, receipt, StandardCopyOption.ATOMIC_MOVE);
            } finally { Files.deleteIfExists(temporary); }
        }
        // A committed receipt makes retries on the same filesystem idempotent.
        var restored = backup.state().equals("READY") ? drive.markDeployment(parent, backup, "RECOVERED") : backup;
        recovery = new Recovery("RESTORED", commit, commit, restored.backupId(), restored.fileId());
        LOG.info("STARTUP_RECOVERY_SUCCESS type=PRE_DEPLOY operation={} bytes={}", restored.operation(), restored.bytes());
        if (canTrackShutdown() && !storage.deploymentLocked()) {
            try {
                var previousOwner = drive.shutdownOwner(parent, renderService);
                if (backup.state().equals("READY") || previousOwner == null || previousOwner.lineage().equals(restored.backupId()))
                    registerShutdownOwner(parent, previousOwner, restored.backupId());
            } catch (RuntimeException failure) {
                LOG.warn("SHUTDOWN_BACKUP_SKIPPED reason={}", CloudBackupService.failureCode(failure));
            }
        }
        pruneDeployments(parent, restored);
    }

    private void pruneDeployments(String parent, GoogleDriveBackupClient.DeploymentArchive restored) {
        try {
            var previous = drive.deploymentHistory(parent).stream().filter(item ->
                !item.fileId().equals(restored.fileId()) && java.util.Set.of("RECOVERED", "ABORTED").contains(item.state())).toList();
            var predecessor = previous.stream().filter(item -> item.target().equals(restored.source())).findFirst()
                .orElse(previous.isEmpty() ? null : previous.getFirst());
            for (var candidate : previous) {
                if (!candidate.equals(predecessor)) drive.deleteDeployment(parent, candidate, restored);
            }
        } catch (RuntimeException failure) {
            LOG.warn("Deployment archive retention postponed ({})", CloudBackupService.failureCode(failure));
        }
    }

    private void registerExistingShutdownOwner() {
        if (!canTrackShutdown() || storage.deploymentLocked()) return;
        try {
            String parent = drive.systemFolder(true);
            var deployment = matching(parent, commit);
            if (deployment != null && deployment.state().equals("READY") || hasOutgoingHandoff(parent)) return;
            String lineage = lineage(deployment);
            var previous = drive.shutdownOwner(parent, renderService);
            if (previous == null || previous.lineage().equals(lineage)) registerShutdownOwner(parent, previous, lineage);
        } catch (RuntimeException failure) {
            LOG.warn("SHUTDOWN_BACKUP_SKIPPED reason={}", CloudBackupService.failureCode(failure));
        }
    }

    private String lineage(GoogleDriveBackupClient.DeploymentArchive archive) {
        return archive != null && archive.state().equals("RECOVERED") ? archive.backupId() : commit;
    }

    private boolean hasOutgoingHandoff(String parent) {
        return drive.deploymentHistory(parent).stream().anyMatch(item -> item.source().equals(commit)
            && java.util.Set.of("READY", "RECOVERED").contains(item.state()));
    }

    private void registerShutdownOwner(String parent, GoogleDriveBackupClient.ShutdownOwner previous, String lineage) {
        var next = new GoogleDriveBackupClient.ShutdownOwner(lineage, bootId);
        if (!next.equals(previous)) drive.claimShutdownOwner(parent, renderService, previous, next);
        shutdownIdentity = new ShutdownIdentity(renderService, commit, next);
    }

    private void recoverShutdown(String parent, GoogleDriveBackupClient.DeploymentArchive deployment) {
        if (!canTrackShutdown() || parent == null || hasOutgoingHandoff(parent))
            throw new RoomError(SERVICE_UNAVAILABLE, "SHUTDOWN_ARCHIVE_MISSING");
        var previous = drive.shutdownOwner(parent, renderService);
        if (previous == null || !previous.lineage().equals(lineage(deployment)))
            throw new RoomError(SERVICE_UNAVAILABLE, "SHUTDOWN_ARCHIVE_MISSING");
        var shutdowns = drive.shutdownHistory(parent, renderService);
        for (var item : shutdowns) {
            if (!item.commit().equals(commit) || !item.owner().equals(previous)) continue;
            LOG.info("STARTUP_RECOVERY_SHUTDOWN_BACKUP_SELECTED operation={} bytes={}", item.operation(), item.bytes());
            try {
                backups.restoreDeployment(item.bytes(), (file, timeout) -> drive.downloadShutdown(item, file, timeout));
            } catch (RuntimeException failure) {
                if (!unusable(failure)) throw failure;
                LOG.warn("STARTUP_RECOVERY_FAILED operation={} reason={}", item.operation(), CloudBackupService.failureCode(failure));
                continue;
            }
            registerShutdownOwner(parent, previous, previous.lineage());
            recovery = new Recovery("SHUTDOWN_RESTORED", commit, item.operation(), item.backupId(), item.fileId());
            LOG.info("STARTUP_RECOVERY_SUCCESS type=GRACEFUL_SHUTDOWN operation={} bytes={}", item.operation(), item.bytes());
            pruneShutdown(parent, item);
            return;
        }
        recoverOlder(parent, previous, shutdowns);
    }

    private record Older(String type, String operation, String backupId, String fileId, Instant snapshotAt, long bytes,
                         DataBackupService.RemoteArchive source) {}

    /** The last shutdown left no usable copy. This service already ran here, so an older copy beats a site that stays closed. */
    private void recoverOlder(String parent, GoogleDriveBackupClient.ShutdownOwner previous,
                              List<GoogleDriveBackupClient.ShutdownArchive> shutdowns) {
        var copies = new java.util.ArrayList<Older>();
        for (var item : shutdowns) {
            if (item.commit().equals(commit) && item.owner().equals(previous)) continue;
            copies.add(new Older("GRACEFUL_SHUTDOWN", item.operation(), item.backupId(), item.fileId(), item.snapshotAt(), item.bytes(),
                (file, timeout) -> drive.downloadShutdown(item, file, timeout)));
        }
        for (var item : drive.deploymentHistory(parent)) {
            if (!item.state().equals("RECOVERED")) continue;
            copies.add(new Older("PRE_DEPLOY", item.operation(), item.backupId(), item.fileId(), Instant.parse(item.createdAt()), item.bytes(),
                (file, timeout) -> drive.downloadDeployment(item, file, timeout)));
        }
        try {
            String folder = drive.checkFolder();
            for (var item : drive.history(folder)) {
                if (!item.verified()) continue;
                copies.add(new Older("MANUAL", null, null, item.id(), Instant.parse(item.createdAt()), item.bytes(),
                    (file, timeout) -> drive.downloadBackup(folder, item, file, timeout)));
            }
        } catch (RuntimeException failure) {
            LOG.warn("STARTUP_RECOVERY_MANUAL_BACKUPS_SKIPPED reason={}", CloudBackupService.failureCode(failure));
        }
        copies.sort(java.util.Comparator.comparing(Older::snapshotAt).reversed());
        for (var copy : copies) {
            try {
                backups.restoreDeployment(copy.bytes(), copy.source());
            } catch (RuntimeException failure) {
                if (!unusable(failure)) throw failure;
                LOG.warn("STARTUP_RECOVERY_FAILED type={} file={} reason={}", copy.type(), copy.fileId(), CloudBackupService.failureCode(failure));
                continue;
            }
            storage.restoredFrom(copy.snapshotAt());
            registerShutdownOwner(parent, previous, previous.lineage());
            recovery = new Recovery("OLDER_BACKUP_RESTORED", commit, copy.operation(), copy.backupId(), copy.fileId());
            LOG.warn("STARTUP_RECOVERY_OLDER_BACKUP type={} snapshotAt={} bytes={} later edits are missing",
                copy.type(), copy.snapshotAt(), copy.bytes());
            return;
        }
        throw new RoomError(SERVICE_UNAVAILABLE, "SHUTDOWN_ARCHIVE_MISSING");
    }

    private static boolean unusable(RuntimeException failure) {
        return java.util.Set.of("CLOUD_BACKUP_INTEGRITY", "BACKUP_INVALID", "BACKUP_CHECKSUM", "BACKUP_VERSION")
            .contains(CloudBackupService.failureCode(failure));
    }

    private void pruneShutdown(String parent, GoogleDriveBackupClient.ShutdownArchive restored) {
        try {
            var old = drive.shutdownHistory(parent, renderService).stream().filter(item -> !item.equals(restored)).skip(1).toList();
            for (var item : old) drive.deleteShutdown(parent, item, restored);
        } catch (RuntimeException failure) {
            LOG.warn("Shutdown archive retention postponed ({})", CloudBackupService.failureCode(failure));
        }
    }

    private GoogleDriveBackupClient.DeploymentArchive matching(String parent, String target) {
        if (parent == null) return null;
        var matches = drive.deploymentHistory(parent).stream()
            .filter(item -> item.operation().equals(target) && !item.state().equals("UPLOADING")).toList();
        if (matches.size() > 1) throw new RoomError(CONFLICT, "DEPLOYMENT_ARCHIVE_AMBIGUOUS");
        return matches.isEmpty() ? null : matches.getFirst();
    }

    @PreDestroy void shutdown() { worker.shutdownNow(); }
}
