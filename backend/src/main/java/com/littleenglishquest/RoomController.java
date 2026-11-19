package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
class RoomController {
    record CreateRequest(String accessCode, GameDeck.Mode mode, List<GameDeck.Entry> entries, String teacherName,
                         Boolean introduceWords, Boolean autoReview) {
        @Override
        public String toString() {
            return "CreateRequest[accessCode=redacted]";
        }
    }
    record UnlockRequest(String accessCode) {
        @Override
        public String toString() { return "UnlockRequest[accessCode=redacted]"; }
    }
    record JoinRequest(String avatar, String name) {}
    record CommandRequest(RoomService.Command command, String roundId, UUID attemptId, String avatar, Boolean ok) {}
    record ChoiceRequest(String roundId, UUID attemptId, String choice) {}
    record SpokenRequest(String roundId, UUID attemptId) {}
    record AvatarRequest(String avatar) {}
    record NameRequest(String name) {}
    record SettingsRequest(Boolean showReadingPrompt) {}

    private final RoomService rooms;
    private final TeacherSessions teachers;
    private final LessonImages images;
    private final LessonStore lessons;

    RoomController(RoomService rooms, TeacherSessions teachers, LessonImages images, LessonStore lessons) {
        this.rooms = rooms;
        this.teachers = teachers;
        this.images = images;
        this.lessons = lessons;
    }

    @GetMapping("/teacher-settings")
    ResponseEntity<Map<String, Boolean>> teacherSettings(HttpServletRequest request) {
        return ok(Map.of("requiresAccessCode", teachers.needsCode(), "supportsVocabulary", true,
            "supportsLibrary", true, "teacher", teachers.isTeacher(request), "child", teachers.isChild(request)));
    }

    @PostMapping("/teacher-session")
    ResponseEntity<Map<String, Boolean>> unlock(HttpServletRequest request, @RequestBody UnlockRequest body) {
        OriginPolicy.require(request);
        teachers.unlock(request, body.accessCode());
        return ok(Map.of("teacher", true));
    }

    @PostMapping("/rooms")
    ResponseEntity<RoomView> create(HttpServletRequest request, @RequestBody CreateRequest body) {
        OriginPolicy.require(request);
        String sessionId = teachers.unlock(request, body.accessCode());
        var game = GameDeck.prepare(body.mode(), body.entries());
        return created(rooms.create(sessionId, game, null, body.teacherName(), Boolean.TRUE.equals(body.introduceWords()),
            Boolean.TRUE.equals(body.autoReview())));
    }

    @GetMapping("/rooms/{code}")
    ResponseEntity<RoomView> snapshot(HttpServletRequest request, @PathVariable String code) {
        return ok(rooms.snapshot(code, request.getSession().getId()));
    }

    @GetMapping("/rooms/{code}/images/{id}")
    ResponseEntity<FileSystemResource> image(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id) {
        rooms.requireRoundImage(code, TeacherSessions.sessionId(request), id);
        return LessonController.imageResponse(images.get(id));
    }

    @PostMapping("/rooms/{code}/join")
    ResponseEntity<RoomView> join(HttpServletRequest request, @PathVariable String code, @RequestBody JoinRequest body) {
        OriginPolicy.require(request);
        return ok(teachers.join(request, rooms, code, body.avatar(), body.name()));
    }

    @PostMapping("/rooms/{code}/commands")
    ResponseEntity<RoomView> command(HttpServletRequest request, @PathVariable String code,
                                    @RequestBody CommandRequest body) {
        OriginPolicy.require(request);
        if (body.command() == null) {
            throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
        }
        return ok(rooms.command(code, TeacherSessions.sessionId(request), body.command(), body.roundId(), body.attemptId(),
            body.avatar(), body.ok()));
    }

    @PostMapping("/rooms/{code}/avatar")
    ResponseEntity<RoomView> changeAvatar(HttpServletRequest request, @PathVariable String code,
                                         @RequestBody AvatarRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.changeAvatar(code, TeacherSessions.sessionId(request), body.avatar()));
    }

    @PostMapping("/rooms/{code}/name")
    ResponseEntity<RoomView> setOwnName(HttpServletRequest request, @PathVariable String code,
                                       @RequestBody NameRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.setOwnName(code, TeacherSessions.sessionId(request), body.name()));
    }

    @PostMapping("/rooms/{code}/players/{avatar}/name")
    ResponseEntity<RoomView> rename(HttpServletRequest request, @PathVariable String code, @PathVariable String avatar,
                                   @RequestBody NameRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.rename(code, TeacherSessions.sessionId(request), avatar, body.name()));
    }

    @PostMapping("/rooms/{code}/choices")
    ResponseEntity<RoomView> choose(HttpServletRequest request, @PathVariable String code,
                                   @RequestBody ChoiceRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.choose(code, TeacherSessions.sessionId(request), body.roundId(), body.attemptId(), body.choice()));
    }

    @PostMapping("/rooms/{code}/spoken")
    ResponseEntity<RoomView> spoken(HttpServletRequest request, @PathVariable String code, @RequestBody SpokenRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.spoken(code, TeacherSessions.sessionId(request), body.roundId(), body.attemptId()));
    }

    @PostMapping("/rooms/{code}/settings")
    ResponseEntity<RoomView> settings(HttpServletRequest request, @PathVariable String code,
                                      @RequestBody SettingsRequest body) {
        OriginPolicy.require(request);
        if (body.showReadingPrompt() == null) {
            throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
        }
        return ok(rooms.setReadingPrompt(code, TeacherSessions.sessionId(request), body.showReadingPrompt()));
    }

    @PostMapping("/rooms/{code}/review-lesson")
    ResponseEntity<Lesson> reviewLesson(HttpServletRequest request, @PathVariable String code) {
        OriginPolicy.require(request);
        var review = rooms.reviewLesson(code, TeacherSessions.sessionId(request));
        return created(lessons.createReview(review.id(), review.lessonName(), review.cards()));
    }

    static <T> ResponseEntity<T> ok(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    static <T> ResponseEntity<T> created(T body) {
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(body);
    }
}
