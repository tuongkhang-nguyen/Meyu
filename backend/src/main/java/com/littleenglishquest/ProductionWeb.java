package com.littleenglishquest;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.availability.ApplicationAvailability;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Profile("production")
@Controller
class ProductionWeb {
    private final ApplicationAvailability availability;
    private final DataMaintenance storage;

    ProductionWeb(ApplicationAvailability availability, DataMaintenance storageMaintenance, @Value("${quest.teacher-access-code}") String accessCode,
                  @Value("${QUEST_PUBLIC_ORIGIN:}") String publicOrigin, @Value("${QUEST_DEV_TUNNEL_ORIGIN:}") String tunnel,
                  @Value("${quest.data-dir}") String dataDir, @Value("${quest.demo.active:false}") boolean demo) {
        if (accessCode.isBlank() && !demo) throw new IllegalStateException("TEACHER_ACCESS_CODE is required in production");
        if (!OriginPolicy.isPublicHttpsOrigin(publicOrigin) || !tunnel.isBlank()) {
            throw new IllegalStateException("Set QUEST_PUBLIC_ORIGIN to the public HTTPS origin and unset QUEST_DEV_TUNNEL_ORIGIN");
        }
        if (!new ClassPathResource("static/index.html").exists()) {
            throw new IllegalStateException("Production requires the packaged frontend distribution");
        }
        Path storage = Path.of(dataDir);
        if (!storage.isAbsolute() || !Files.isDirectory(storage)) {
            throw new IllegalStateException("QUEST_DATA_DIR must point to an existing absolute storage directory");
        }
        try {
            Files.delete(Files.createTempFile(storage, ".meyu-storage-check-", ".tmp"));
        } catch (IOException | SecurityException inaccessible) {
            throw new IllegalStateException("QUEST_DATA_DIR must be writable by the application");
        }
        this.availability = availability;
        this.storage = storageMaintenance;
    }

    @GetMapping("/healthz")
    ResponseEntity<Map<String, String>> health() {
        boolean ready = storage.startupReady() && availability.getReadinessState() == ReadinessState.ACCEPTING_TRAFFIC;
        return ResponseEntity.status(ready ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
            .cacheControl(CacheControl.noStore()).body(Map.of("status", ready ? "UP" : "NOT_READY"));
    }

    @GetMapping({"/", "/lessons", "/lessons/{*route}", "/vocabulary", "/vocabulary/",
        "/website-settings", "/website-settings/", "/join/{*route}", "/teacher/{*route}"})
    String page(HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-cache");
        return "forward:/index.html";
    }
}
