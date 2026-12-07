package com.littleenglishquest;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/backup/cloud")
final class CloudBackupController {
    record Deletion(String id, GoogleDriveBackupClient.DeleteMode mode, boolean confirmed) {}
    record Retention(GoogleDriveBackupClient.DeleteMode mode, boolean confirmed) {}
    private final CloudBackupService backups;
    private final TeacherSessions teachers;

    CloudBackupController(CloudBackupService backups, TeacherSessions teachers) {
        this.backups = backups;
        this.teachers = teachers;
    }

    @GetMapping("/status")
    ResponseEntity<CloudBackupService.Status> status(HttpServletRequest request) {
        teachers.requireTeacher(request);
        return RoomController.ok(backups.status());
    }

    @PostMapping("/check")
    ResponseEntity<CloudBackupService.Status> check(HttpServletRequest request) {
        requireTeacherMutation(request);
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(backups.checkConnection());
    }

    @PostMapping("/start")
    ResponseEntity<CloudBackupService.Status> start(HttpServletRequest request,
            @RequestHeader(value = DataMaintenance.GENERATION_HEADER, required = false) String generation) {
        requireTeacherMutation(request);
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(backups.start(generation));
    }

    @PostMapping("/refresh")
    ResponseEntity<CloudBackupService.Status> refresh(HttpServletRequest request) {
        requireTeacherMutation(request);
        return accepted(backups.refresh());
    }

    @PostMapping("/delete")
    ResponseEntity<CloudBackupService.Status> delete(HttpServletRequest request, @RequestBody Deletion command) {
        requireTeacherMutation(request);
        return accepted(backups.delete(command.id(), command.mode(), command.confirmed()));
    }

    @PostMapping("/retention")
    ResponseEntity<CloudBackupService.Status> retention(HttpServletRequest request, @RequestBody Retention command) {
        requireTeacherMutation(request);
        return accepted(backups.retention(command.mode(), command.confirmed()));
    }

    private static ResponseEntity<CloudBackupService.Status> accepted(CloudBackupService.Status status) {
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(status);
    }

    private void requireTeacherMutation(HttpServletRequest request) {
        OriginPolicy.require(request);
        teachers.requireTeacher(request);
    }
}
