package com.littleenglishquest;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.core.annotation.Order;
import org.springframework.core.Ordered;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
final class DataMaintenance extends OncePerRequestFilter {
    static final String DEPLOYMENT_PATH = "/api/admin/deployment";
    static final String GENERATION_HEADER = "X-Storage-Generation";
    private static final String GENERATION_ATTRIBUTE = DataMaintenance.class.getName() + ".generation";
    final Path root;
    final Path work;
    final Path transaction;
    final Path deploymentBarrier;
    final ReentrantReadWriteLock lock = new ReentrantReadWriteLock(true);
    private volatile java.time.Instant restoredFrom;
    private volatile boolean startupReady;
    private volatile boolean shuttingDown;
    private volatile String generation = UUID.randomUUID().toString();

    @org.springframework.beans.factory.annotation.Autowired
    DataMaintenance(@Value("${quest.data-dir}") String directory,
            @Value("${QUEST_DEPLOYMENT_RECOVERY:false}") boolean recovery) {
        root = Path.of(directory).toAbsolutePath().normalize();
        work = root.resolve(".meyu-backup");
        transaction = work.resolve("transaction");
        deploymentBarrier = work.resolve("deployment-barrier");
        startupReady = !recovery;
    }
    DataMaintenance(String directory) { this(directory, false); }

    /** Set when startup had to use an older backup, so the teacher can be told which edits may be missing. */
    java.time.Instant restoredFrom() { return restoredFrom; }
    void restoredFrom(java.time.Instant snapshot) { restoredFrom = snapshot; }
    boolean startupReady() { return startupReady; }
    boolean shuttingDown() { return shuttingDown; }
    void beginShutdown() { shuttingDown = true; }
    void startupCompleted() { startupReady = true; }
    /** Requests wait until the Supabase data is loaded. */
    void awaitDatabase() { startupReady = false; }
    boolean deploymentLocked() { return !Files.notExists(deploymentBarrier, LinkOption.NOFOLLOW_LINKS); }

    boolean recoveryRequired() {
        return !Files.notExists(transaction, LinkOption.NOFOLLOW_LINKS);
    }

    String generation() { return generation; }

    void rotateGeneration() {
        if (!lock.isWriteLockedByCurrentThread()) throw new IllegalStateException("Storage write lock required");
        generation = UUID.randomUUID().toString();
    }

    static String requireGeneration(HttpServletRequest request) {
        String current = (String) request.getAttribute(GENERATION_ATTRIBUTE);
        if (current == null || !current.equals(request.getHeader(GENERATION_HEADER))) throw generationConflict();
        return current;
    }

    static RoomError generationConflict() {
        return new RoomError(org.springframework.http.HttpStatus.CONFLICT, "STORAGE_GENERATION_CONFLICT");
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = path(request);
        if (within(path, DEPLOYMENT_PATH)) return true;
        return !within(path, "/api") && !within(path, "/ws");
    }

    private static String path(HttpServletRequest request) {
        String path = request.getServletPath();
        return path.isEmpty() ? request.getRequestURI().substring(request.getContextPath().length()) : path;
    }

    private static boolean storageRoute(HttpServletRequest request, String path) {
        return within(path, "/api/lessons") || within(path, "/api/curricula") || within(path, "/api/website-settings")
            || within(path, "/api/pupils")
            || path.equals("/api/scene-templates/find-preview")
            || path.startsWith("/api/rooms/") && path.contains("/images/")
            || "POST".equals(request.getMethod()) && within(path, "/api/rooms")
                && (path.equals("/api/rooms") || path.endsWith("/commands") || path.endsWith("/game") || path.endsWith("/review-lesson"));
    }

    private static boolean within(String path, String prefix) {
        return path.equals(prefix) || path.startsWith(prefix + "/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws IOException, ServletException {
        if (!startupReady) {
            unavailable(response, "DEPLOYMENT_NOT_READY");
            return;
        }
        String path = path(request);
        boolean writes = within(path, "/ws") || !java.util.Set.of("GET", "HEAD", "OPTIONS").contains(request.getMethod());
        if (writes && shuttingDown) {
            unavailable(response, "BACKUP_BUSY");
            return;
        }
        boolean guarded = storageRoute(request, path);
        if (within(path, "/api/admin/backup")) {
            if (writes && shuttingDown) unavailable(response, "BACKUP_BUSY");
            else if (writes && deploymentLocked()) unavailable(response, "DEPLOYMENT_WRITE_LOCKED");
            else chain.doFilter(request, response);
            return;
        }
        if (!writes && !guarded) {
            chain.doFilter(request, response);
            return;
        }
        var read = lock.readLock();
        if (!read.tryLock()) {
            unavailable(response, "BACKUP_BUSY");
            return;
        }
        try {
            if (writes && deploymentLocked()) unavailable(response, "DEPLOYMENT_WRITE_LOCKED");
            else if (guarded && recoveryRequired()) unavailable(response, "BACKUP_RECOVERY_REQUIRED");
            else {
                if (guarded) {
                    request.setAttribute(GENERATION_ATTRIBUTE, generation);
                    response.setHeader(GENERATION_HEADER, generation);
                }
                chain.doFilter(request, response);
            }
        } finally {
            read.unlock();
        }
    }

    private static void unavailable(HttpServletResponse response, String code) throws IOException {
        response.setStatus(503);
        response.setContentType("application/json");
        response.setHeader("Cache-Control", "no-store");
        response.getWriter().write("{\"code\":\"" + code + "\"}");
    }
}
