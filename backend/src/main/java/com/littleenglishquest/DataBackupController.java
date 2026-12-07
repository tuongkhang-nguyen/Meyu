package com.littleenglishquest;

import static com.littleenglishquest.RoomController.ok;
import static org.springframework.http.HttpStatus.BAD_REQUEST;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/backup")
final class DataBackupController {
    record Confirmation(UUID token, boolean confirmed) {}
    record Token(UUID token) {}

    private final DataBackupService backups;
    private final TeacherSessions teachers;

    DataBackupController(DataBackupService backups, TeacherSessions teachers) {
        this.backups = backups;
        this.teachers = teachers;
    }

    @GetMapping("/status")
    ResponseEntity<DataBackupService.Status> status(HttpServletRequest request) {
        teachers.requireTeacher(request);
        return ok(backups.status());
    }

    @PostMapping("/prepare-download")
    ResponseEntity<DataBackupService.Download> prepare(HttpServletRequest request) {
        return ok(backups.prepareDownload(mutation(request)));
    }

    @GetMapping("/download")
    void download(HttpServletRequest request, HttpServletResponse response, @RequestParam UUID ticket) throws IOException {
        String owner = teachers.requireTeacher(request);
        try {
            backups.download(owner, ticket, (filename, bytes) -> {
                response.setContentType("application/zip");
                response.setContentLengthLong(bytes);
                response.setHeader(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(filename).build().toString());
                response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
                response.setHeader("X-Content-Type-Options", "nosniff");
                return response.getOutputStream();
            });
        } catch (RoomError failure) {
            if (response.isCommitted()) throw new IOException("Backup download interrupted");
            response.reset();
            throw failure;
        }
    }

    @PostMapping(path = "/preview", consumes = "application/zip")
    ResponseEntity<DataBackupService.Preview> preview(HttpServletRequest request,
            @RequestHeader(value = "X-Backup-Filename", defaultValue = "Meyu-Backup.zip") String encoded) throws IOException {
        String owner = mutation(request);
        String filename;
        try {
            filename = URLDecoder.decode(encoded, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException failure) {
            throw DataBackupArchive.invalid();
        }
        if (filename.length() > 200 || filename.contains("/") || filename.contains("\\")
            || filename.codePoints().anyMatch(Character::isISOControl)) throw DataBackupArchive.invalid();
        // A raw ZIP body keeps this endpoint separate from the existing multipart limits.
        return ok(backups.preview(owner, filename, request.getInputStream(), request.getContentLengthLong()));
    }

    @PostMapping("/restore")
    ResponseEntity<DataBackupService.Restored> restore(HttpServletRequest request, @RequestBody Confirmation command) {
        String owner = mutation(request);
        if (!command.confirmed() || command.token() == null) throw new RoomError(BAD_REQUEST, "BACKUP_CONFIRM");
        return ok(backups.restore(owner, command.token()));
    }

    @PostMapping("/discard")
    ResponseEntity<Boolean> discard(HttpServletRequest request, @RequestBody Token command) {
        backups.discard(mutation(request), command.token());
        return ok(true);
    }

    @PostMapping("/recover")
    ResponseEntity<DataBackupService.Recovery> recover(HttpServletRequest request) {
        mutation(request);
        return ok(backups.recover());
    }

    private String mutation(HttpServletRequest request) {
        OriginPolicy.require(request);
        return teachers.requireTeacher(request);
    }
}
