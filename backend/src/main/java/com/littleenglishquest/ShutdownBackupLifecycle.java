package com.littleenglishquest;

import java.util.UUID;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

@Component
final class ShutdownBackupLifecycle implements SmartLifecycle {
    private static final org.slf4j.Logger LOG = LoggerFactory.getLogger(ShutdownBackupLifecycle.class);
    private final DataMaintenance storage;
    private final DeploymentBackup deployments;
    private final CloudBackupService cloud;
    private final long timeoutNanos;
    private final AtomicBoolean started = new AtomicBoolean();
    private final CompletableFuture<Void> finished = new CompletableFuture<>();
    private volatile boolean running;

    @org.springframework.beans.factory.annotation.Autowired
    ShutdownBackupLifecycle(DataMaintenance storage, DeploymentBackup deployments, CloudBackupService cloud,
            @Value("${QUEST_SHUTDOWN_BACKUP_TIMEOUT_SECONDS:20}") int timeoutSeconds,
            @Value("${spring.lifecycle.timeout-per-shutdown-phase}") Duration phaseTimeout) {
        if (timeoutSeconds < 1 || timeoutSeconds > 240) throw new IllegalArgumentException("Invalid shutdown backup timeout");
        this.storage = storage;
        this.deployments = deployments;
        this.cloud = cloud;
        timeoutNanos = Math.min(TimeUnit.SECONDS.toNanos(timeoutSeconds),
            Math.max(0, phaseTimeout.toNanos() - TimeUnit.MILLISECONDS.toNanos(500)));
    }

    ShutdownBackupLifecycle(DataMaintenance storage, DeploymentBackup deployments, CloudBackupService cloud, int timeoutSeconds) {
        this(storage, deployments, cloud, timeoutSeconds, Duration.ofSeconds(timeoutSeconds + 5L));
    }

    @Override public int getPhase() { return WebServerApplicationContext.GRACEFUL_SHUTDOWN_PHASE; }
    @Override public boolean isRunning() { return running; }
    @Override public void start() { running = true; }
    @Override public void stop() { stop(() -> {}); }

    @Override public void stop(Runnable callback) {
        finished.whenComplete((ignored, failure) -> callback.run());
        if (!started.compareAndSet(false, true)) return;
        if (!deployments.canTrackShutdown()) {
            skip("disabled_or_not_render_production");
            return;
        }
        if (timeoutNanos == 0) {
            skip("shutdown_phase_too_short");
            return;
        }
        long began = System.nanoTime();
        long deadline = began + timeoutNanos;
        storage.beginShutdown();
        var identity = deployments.shutdownIdentity();
        if (!storage.startupReady() || storage.recoveryRequired() || storage.deploymentLocked() || identity == null) {
            skip(storage.deploymentLocked() ? "deployment_handoff" : "storage_or_lineage_not_ready");
            return;
        }
        String operation = UUID.randomUUID().toString();
        LOG.info("SHUTDOWN_BACKUP_STARTED type=GRACEFUL_SHUTDOWN operation={}", operation);
        Future<?> task;
        try {
            task = cloud.submitShutdownBackup(() -> save(identity, operation, began, deadline));
        } catch (RuntimeException busy) {
            skip(CloudBackupService.failureCode(busy));
            return;
        }
        CompletableFuture.delayedExecutor(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS).execute(() -> {
            if (running && !finished.isDone()) {
                task.cancel(true);
                complete("SHUTDOWN_BACKUP_TIMEOUT", operation, began, null, "deadline");
            }
        });
    }

    private void save(DeploymentBackup.ShutdownIdentity identity, String operation, long began, long deadline) {
        try {
            var archive = cloud.saveShutdownBackup(identity, operation, deadline, bytes ->
                LOG.info("SHUTDOWN_BACKUP_UPLOADING type=GRACEFUL_SHUTDOWN operation={} bytes={}", operation, bytes));
            DataBackupService.checkShutdownDeadline(deadline);
            complete("SHUTDOWN_BACKUP_SUCCESS", operation, began, archive.bytes(), null);
        } catch (Exception failure) {
            String code = CloudBackupService.failureCode(failure);
            boolean timedOut = System.nanoTime() >= deadline || "CLOUD_BACKUP_TIMEOUT".equals(code);
            complete(timedOut ? "SHUTDOWN_BACKUP_TIMEOUT" : "SHUTDOWN_BACKUP_FAILED", operation, began, null, code);
        }
    }

    private synchronized void complete(String event, String operation, long began, Long bytes, String reason) {
        if (finished.isDone()) return;
        long elapsed = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - began);
        if (bytes != null) {
            LOG.info("SHUTDOWN_BACKUP_VERIFIED type=GRACEFUL_SHUTDOWN operation={} bytes={}", operation, bytes);
            LOG.info("{} type=GRACEFUL_SHUTDOWN operation={} elapsedMs={} bytes={}", event, operation, elapsed, bytes);
        } else {
            LOG.warn("{} type=GRACEFUL_SHUTDOWN operation={} elapsedMs={} reason={}", event, operation, elapsed, reason);
        }
        running = false;
        finished.complete(null);
    }

    private void skip(String reason) {
        LOG.info("SHUTDOWN_BACKUP_SKIPPED type=GRACEFUL_SHUTDOWN reason={}", reason);
        running = false;
        finished.complete(null);
    }
}
