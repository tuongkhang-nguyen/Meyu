package com.littleenglishquest;

import static com.littleenglishquest.RoomController.ok;
import static org.springframework.http.HttpStatus.BAD_REQUEST;

import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/website-settings")
class WebsiteSettingsController {
    record Logo(UUID id) {}
    record Reset(String group) {}

    private final WebsiteSettingsStore settings;
    private final TeacherSessions teachers;

    WebsiteSettingsController(WebsiteSettingsStore settings, TeacherSessions teachers) {
        this.settings = settings;
        this.teachers = teachers;
    }

    @GetMapping
    ResponseEntity<WebsiteSettings.Appearance> appearance() {
        return ok(settings.get().appearance());
    }

    @GetMapping("/logo")
    ResponseEntity<FileSystemResource> logo(@RequestParam(name = "v", defaultValue = "") String version) {
        var logo = settings.publicLogo();
        // Without the current version in the address, the same URL can show another logo later.
        return logo.getFileName().toString().equals(version + ".png") ? LessonController.imageResponse(logo)
            : LessonController.imageResponse(logo, org.springframework.http.CacheControl.noStore());
    }

    @GetMapping("/manage")
    ResponseEntity<WebsiteSettings> manage(HttpServletRequest request) {
        teachers.requireTeacher(request);
        return ok(settings.get());
    }

    @PostMapping("/manage/reset")
    ResponseEntity<WebsiteSettings> reset(HttpServletRequest request, @RequestBody Reset reset) {
        requireTeacherMutation(request);
        DataMaintenance.requireGeneration(request);
        var defaults = WebsiteSettings.defaults();
        return ok(switch (reset.group()) {
            case "appearance" -> settings.saveLook(defaults.look());
            case "identity" -> settings.saveIdentity(defaults.identity());
            case "sound" -> settings.saveSound(defaults.sound());
            case null, default -> throw new RoomError(BAD_REQUEST, "WEBSITE_SETTINGS_INVALID");
        });
    }

    @PostMapping("/manage/details")
    ResponseEntity<WebsiteSettings> saveDetails(HttpServletRequest request, @RequestBody WebsiteSettings.Identity identity) {
        requireTeacherMutation(request);
        DataMaintenance.requireGeneration(request);
        return ok(settings.saveIdentity(identity));
    }

    @PostMapping("/manage/appearance")
    ResponseEntity<WebsiteSettings> saveLook(HttpServletRequest request, @RequestBody WebsiteSettings.Look look) {
        requireTeacherMutation(request);
        DataMaintenance.requireGeneration(request);
        return ok(settings.saveLook(look));
    }

    @PostMapping("/manage/sound")
    ResponseEntity<WebsiteSettings> saveSound(HttpServletRequest request, @RequestBody WebsiteSettings.Sound sound) {
        requireTeacherMutation(request);
        DataMaintenance.requireGeneration(request);
        return ok(settings.saveSound(sound));
    }

    @PostMapping("/manage/logos")
    ResponseEntity<Logo> upload(HttpServletRequest request, @RequestParam("image") MultipartFile file) {
        requireTeacherMutation(request);
        return RoomController.created(new Logo(settings.uploadLogo(file)));
    }

    @GetMapping("/manage/logos/{id}")
    ResponseEntity<FileSystemResource> preview(HttpServletRequest request, @PathVariable UUID id) {
        teachers.requireTeacher(request);
        return LessonController.imageResponse(settings.privateLogo(id));
    }

    private void requireTeacherMutation(HttpServletRequest request) {
        OriginPolicy.require(request);
        teachers.requireTeacher(request);
    }
}
