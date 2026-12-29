package com.littleenglishquest;

import static org.springframework.http.HttpStatus.CONFLICT;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.filter.OncePerRequestFilter;

/** Runs inside the demo only: fills in the sample data and puts it back for the next visitor. */
@Component
@ConditionalOnProperty(name = "quest.demo.active", havingValue = "true")
@Order(Ordered.HIGHEST_PRECEDENCE + 10) // Before DataMaintenance, whose read lock would block a reset.
class DemoVisits extends OncePerRequestFilter implements ApplicationRunner {
    private static final org.slf4j.Logger LOG = LoggerFactory.getLogger(DemoVisits.class);
    /** The demo shares its disk with the real site. */
    private static final long MAX_IMAGE_BYTES = 200 * 1024 * 1024L;

    private final DataBackupService backups;
    private final DataMaintenance storage;
    /** After such a pause the previous visitor has left: an open classroom sends a request every few seconds. */
    private final Duration quietLimit;
    private volatile long lastRequest = System.nanoTime();
    private volatile long lastVisit = lastRequest;

    DemoVisits(DataBackupService backups, DataMaintenance storage, @Value("${quest.demo.quiet-limit}") Duration quietLimit) {
        this.backups = backups;
        this.storage = storage;
        this.quietLimit = quietLimit;
    }

    @Override public void run(ApplicationArguments arguments) throws IOException { restore(); }

    /** Includes health checks, so an uptime monitor keeps the demo open. */
    Duration idleFor() { return since(lastRequest); }

    private static Duration since(long moment) { return Duration.ofNanos(System.nanoTime() - moment); }

    void restore() throws IOException {
        try (var sample = new ClassPathResource("demo/meyu-demo.zip").getInputStream()) {
            backups.restoreSample(sample);
        }
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        lastRequest = System.nanoTime();
        // An uptime monitor is not a visitor: it neither resets the data nor delays the reset for the next visitor.
        boolean visitor = !request.getRequestURI().endsWith("/healthz");
        boolean newVisit = visitor && since(lastVisit).compareTo(quietLimit) >= 0 && request.getSession(false) == null;
        if (visitor) lastVisit = System.nanoTime();
        if (newVisit) {
            try { restore(); }
            catch (RoomError keepCurrentData) { LOG.warn("The demo data was not reset ({})", keepCurrentData.code); }
        }
        response.setHeader("X-Robots-Tag", "noindex");
        if (upload(request) && imageBytes() > MAX_IMAGE_BYTES) {
            response.setStatus(CONFLICT.value());
            response.setContentType("application/json");
            response.getWriter().write("{\"code\":\"DEMO_FULL\"}");
            return;
        }
        chain.doFilter(request, response);
    }

    private static boolean upload(HttpServletRequest request) {
        String type = request.getContentType();
        return type != null && (type.startsWith("multipart/") || type.startsWith("application/pdf"));
    }

    private long imageBytes() throws IOException {
        long bytes = 0;
        for (String folder : new String[] { "images", "website-logos", "derived/object-images" }) {
            Path directory = storage.root.resolve(folder);
            if (!Files.isDirectory(directory)) continue;
            try (var files = Files.newDirectoryStream(directory)) {
                for (Path file : files) bytes += file.toFile().length();
            }
        }
        return bytes;
    }
}

@RestController
@ConditionalOnProperty(name = "quest.demo.active", havingValue = "true")
class DemoController {
    private final DemoVisits visits;
    private final TeacherSessions teachers;

    DemoController(DemoVisits visits, TeacherSessions teachers) {
        this.visits = visits;
        this.teachers = teachers;
    }

    // Under the backup path, because DataMaintenance leaves the storage lock of those requests to DataBackupService.
    @PostMapping("/api/admin/backup/sample")
    ResponseEntity<Boolean> reset(HttpServletRequest request) throws IOException {
        OriginPolicy.require(request);
        teachers.requireTeacher(request);
        visits.restore();
        return RoomController.ok(true);
    }
}
