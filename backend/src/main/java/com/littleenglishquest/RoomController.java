package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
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
    record RejoinRequest(String code) {
        @Override
        public String toString() { return "RejoinRequest[code=redacted]"; }
    }
    record CommandRequest(RoomService.Command command, String roundId, UUID attemptId, String avatar, Boolean ok,
                          UUID playerId, UUID gameId) {}
    record ChoiceRequest(String roundId, UUID attemptId, String choice) {}
    record SpokenRequest(String roundId, UUID attemptId) {}
    record AvatarRequest(String avatar) {}
    record NameRequest(String name) {}
    record SettingsRequest(Boolean showReadingPrompt) {}
    record ExtendRequest(Instant expiresAt) {}
    record PauseRequest(Boolean teacherSpeaking, UUID stepId, Long pauseVersion) {}
    record ScreenRequest(UUID gameId, RoomView.ScreenPanel panel, Boolean visible, Integer width, UUID shownHelpId) {}
    record SupportRequest(UUID gameId, RoomView.ScreenAction action) {}
    record ChangeGameRequest(UUID gameId, UUID lessonId, GameDeck.Mode mode, int choiceCount,
                             boolean introduceWords, boolean autoReview) {}
    record ReviewRequest(UUID gameId) {}

    private final RoomService rooms;
    private final TeacherSessions teachers;
    private final LessonImages images;
    private final LessonStore lessons;
    private final LessonDecks decks;

    RoomController(RoomService rooms, TeacherSessions teachers, LessonImages images, LessonStore lessons, LessonDecks decks) {
        this.rooms = rooms;
        this.teachers = teachers;
        this.images = images;
        this.lessons = lessons;
        this.decks = decks;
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

    @PostMapping("/rooms/{code}/extend")
    ResponseEntity<RoomView> extend(HttpServletRequest request, @PathVariable String code, @RequestBody ExtendRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.extend(code, TeacherSessions.sessionId(request), body.expiresAt()));
    }

    @PostMapping("/rooms/{code}/pause")
    ResponseEntity<RoomView> pause(HttpServletRequest request, @PathVariable String code, @RequestBody PauseRequest body) {
        OriginPolicy.require(request);
        if (body.teacherSpeaking() == null || body.stepId() == null || body.pauseVersion() == null) {
            throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
        }
        return ok(rooms.setTeacherSpeaking(code, TeacherSessions.sessionId(request),
            body.teacherSpeaking(), body.stepId(), body.pauseVersion()));
    }

    @GetMapping("/rooms/{code}/screens")
    ResponseEntity<List<RoomView.Screen>> screens(HttpServletRequest request, @PathVariable String code) {
        return ok(rooms.screens(code, TeacherSessions.sessionId(request)));
    }

    @GetMapping("/rooms/{code}/players/{playerId}/screen")
    ResponseEntity<RoomView.ScreenPreview> screen(HttpServletRequest request, @PathVariable String code, @PathVariable UUID playerId) {
        return ok(rooms.screen(code, TeacherSessions.sessionId(request), playerId));
    }

    @PostMapping("/rooms/{code}/screen")
    ResponseEntity<Map<String, Boolean>> updateScreen(HttpServletRequest request, @PathVariable String code, @RequestBody ScreenRequest body) {
        OriginPolicy.require(request);
        rooms.updateScreen(code, TeacherSessions.sessionId(request), body.gameId(), body.panel(), body.visible(), body.width(), body.shownHelpId());
        return ok(Map.of("accepted", true));
    }

    @PostMapping("/rooms/{code}/players/{playerId}/support")
    ResponseEntity<RoomView> support(HttpServletRequest request, @PathVariable String code, @PathVariable UUID playerId,
                                     @RequestBody SupportRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.support(code, TeacherSessions.sessionId(request), playerId, body.gameId(), body.action()));
    }

    @GetMapping("/rooms/{code}/images/{id}")
    ResponseEntity<FileSystemResource> image(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id) {
        rooms.requireRoundImage(code, TeacherSessions.sessionId(request), id);
        return LessonController.imageResponse(images.get(id));
    }

    @PostMapping("/rooms/{code}/join")
    ResponseEntity<RoomView> join(HttpServletRequest request, @PathVariable String code, @RequestBody JoinRequest body) {
        OriginPolicy.require(request);
        return ok(teachers.join(request, session -> rooms.join(code, session, body.avatar(), body.name())));
    }

    @PostMapping("/rooms/{code}/players/{playerId}/rejoin-code")
    ResponseEntity<RoomView.RejoinCode> issueRejoinCode(HttpServletRequest request, @PathVariable String code,
                                                       @PathVariable UUID playerId) {
        OriginPolicy.require(request);
        return created(rooms.issueRejoinCode(code, TeacherSessions.sessionId(request), playerId));
    }

    @PostMapping("/rooms/{code}/rejoin")
    ResponseEntity<RoomView> rejoin(HttpServletRequest request, @PathVariable String code, @RequestBody RejoinRequest body) {
        OriginPolicy.require(request);
        return ok(teachers.join(request, session -> rooms.rejoin(code, session, body.code())));
    }

    @PostMapping("/rooms/{code}/commands")
    ResponseEntity<RoomView> command(HttpServletRequest request, @PathVariable String code,
                                    @RequestBody CommandRequest body) {
        OriginPolicy.require(request);
        if (body.command() == null) {
            throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
        }
        return ok(rooms.command(code, TeacherSessions.sessionId(request), body.command(), body.roundId(), body.attemptId(),
            Objects.toString(body.playerId(), body.avatar()), body.ok(), body.gameId()));
    }

    @PostMapping("/rooms/{code}/game")
    ResponseEntity<RoomView> changeGame(HttpServletRequest request, @PathVariable String code, @RequestBody ChangeGameRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.changeGame(code, TeacherSessions.sessionId(request), body.gameId(), previous -> {
            if (body.mode() == GameDeck.Mode.FARM && body.lessonId() == null) {
                return new RoomService.GameSetup(GameDeck.prepare(GameDeck.Mode.FARM, null), null,
                    body.introduceWords(), body.autoReview());
            }
            Lesson.Draft draft = body.lessonId() == null
                ? new Lesson.Draft(previous.lessonName() != null ? previous.lessonName()
                    : previous.deck().mode() == GameDeck.Mode.FARM ? "Farm Animals" : "Bài từ vựng", "", previous.deck().introCards())
                : lessons.get(body.lessonId()).draft();
            var game = decks.build(decks.draft(draft), body.mode(), body.choiceCount());
            return new RoomService.GameSetup(game, draft.name(), body.introduceWords(), body.autoReview());
        }));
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

    @PostMapping("/rooms/{code}/players/{player}/name")
    ResponseEntity<RoomView> rename(HttpServletRequest request, @PathVariable String code, @PathVariable String player,
                                   @RequestBody NameRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.rename(code, TeacherSessions.sessionId(request), player, body.name()));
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
    ResponseEntity<Lesson> reviewLesson(HttpServletRequest request, @PathVariable String code,
                                        @RequestBody(required = false) ReviewRequest body) {
        OriginPolicy.require(request);
        var review = rooms.reviewLesson(code, TeacherSessions.sessionId(request), body == null ? null : body.gameId());
        return created(lessons.createReview(review.id(), review.lessonName(), review.cards()));
    }

    static <T> ResponseEntity<T> ok(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    static <T> ResponseEntity<T> created(T body) {
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(body);
    }
}
