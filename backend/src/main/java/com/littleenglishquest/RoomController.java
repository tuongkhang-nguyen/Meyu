package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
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
    @GetMapping("/rooms/{code}/word-race/audio/{gameId}/{attemptId}")
    ResponseEntity<Resource> raceAudio(HttpServletRequest request, @PathVariable String code, @PathVariable UUID gameId,
                                     @PathVariable UUID attemptId) {
        String word = rooms.raceListeningWord(code, TeacherSessions.sessionId(request), gameId, attemptId);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.parseMediaType("audio/wav"))
            .body(new ByteArrayResource(RaceSpeech.wave(word))); // Safari needs byte-range responses for media.
    }

    record CreateRequest(String accessCode, GameDeck.Mode mode, List<GameDeck.Entry> entries, String teacherName,
                         Boolean introduceWords, Boolean autoReview, Boolean autoReveal, List<UUID> pupilIds) {
        @Override
        public String toString() {
            return "CreateRequest[accessCode=redacted]";
        }
    }
    record UnlockRequest(String accessCode) {
        @Override
        public String toString() { return "UnlockRequest[accessCode=redacted]"; }
    }
    record JoinRequest(String avatar, String name, UUID pupilId) {}
    record PupilsRequest(List<UUID> pupilIds) {}
    record RejoinRequest(String code) {
        @Override
        public String toString() { return "RejoinRequest[code=redacted]"; }
    }
    record CommandRequest(RoomService.Command command, String roundId, UUID attemptId, String avatar, Boolean ok,
                          UUID playerId, UUID gameId, Integer tile, Integer openedCount, Long mysteryVersion, java.util.Map<UUID, Integer> findAttempts, Boolean discardFind) {}
    record BuzzRequest(UUID gameId, String roundId, UUID attemptId, Long mysteryVersion) {}
    record MysteryAnswerRequest(UUID gameId, String roundId, UUID attemptId, Long mysteryVersion, UUID option) {}
    record FindImageRequest(UUID gameId, String roundId, UUID attemptId, UUID imageId) {}
    record WheelRequest(UUID gameId, String roundId, UUID attemptId, LuckyWheel.Action action,
                        UUID playerId, LuckyWheel.Mark mark, UUID controlId) {}
    record ChoiceRequest(String roundId, UUID attemptId, String choice, Integer position, Integer step, UUID gameId) {}
    record SpokenRequest(String roundId, UUID attemptId) {}
    record AvatarRequest(String avatar) {}
    record NameRequest(String name) {}
    record SettingsRequest(Boolean showReadingPrompt) {}
    record ExtendRequest(Instant expiresAt) {}
    record PauseRequest(Boolean teacherSpeaking, UUID stepId, Long pauseVersion) {}
    record ScreenRequest(UUID gameId, Boolean visible) {}
    record ChangeGameRequest(UUID gameId, UUID lessonId, GameDeck.Mode mode, int choiceCount,
                             boolean introduceWords, Boolean autoReview, MissingLetters.Settings letters,
                             Curriculum.Selection curriculum, Boolean allowDefaultImages, MysteryGame.Settings mystery, FindObjects.Settings findObjects,
                             LuckyWheel.Settings wheel, SentenceBuilder.Settings sentence, Boolean unitOnly, Integer raceQuestions,
                             WordRace.Settings raceSettings, Boolean autoReveal) {}
    record ReviewRequest(UUID gameId) {}
    record FindPreviewRequest(UUID lessonId, Curriculum.Selection curriculum, String roomCode, UUID gameId, FindObjects.Settings settings) {}
    record FindPreview(List<FindObjects.Scene> scenes, Map<String, String> words, int totalVocabulary, String fallback, String proof) {}

    private final RoomService rooms;
    private final TeacherSessions teachers;
    private final LessonImages images;
    private final LessonStore lessons;
    private final LessonDecks decks;
    private final WebsiteSettingsStore website;
    private final CurriculumDecks curriculumDecks;
    private final PupilStore pupils;

    RoomController(RoomService rooms, TeacherSessions teachers, LessonImages images, LessonStore lessons, LessonDecks decks,
                   WebsiteSettingsStore website, CurriculumDecks curriculumDecks, PupilStore pupils) {
        this.rooms = rooms;
        this.teachers = teachers;
        this.images = images;
        this.lessons = lessons;
        this.decks = decks;
        this.website = website;
        this.curriculumDecks = curriculumDecks;
        this.pupils = pupils;
    }

    @GetMapping("/reward-policy")
    ResponseEntity<RoomRewards.Policy> rewardPolicy() {
        return ok(RoomRewards.POLICY);
    }

    @GetMapping("/teacher-settings")
    ResponseEntity<Map<String, Boolean>> teacherSettings(HttpServletRequest request) {
        return ok(Map.of("requiresAccessCode", teachers.needsCode(), "supportsVocabulary", true,
            "supportsLibrary", true, "teacher", teachers.isTeacher(request), "child", teachers.isChild(request),
            "canUnlock", teachers.canUnlock()));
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
        var site = website.get();
        return created(rooms.create(sessionId, new RoomService.GameSetup(game, null, Boolean.TRUE.equals(body.introduceWords()),
            null, null, null, body.autoReveal()), body.teacherName(), false, !site.reduceMotion(), site.look(), site.sound(), body.pupilIds()));
    }

    @GetMapping("/rooms/{code}")
    ResponseEntity<RoomView> snapshot(HttpServletRequest request, @PathVariable String code) {
        RoomView view = rooms.snapshot(code, TeacherSessions.sessionId(request));
        if (view instanceof RoomView.Guest) request.getSession();
        return ok(view);
    }

    @GetMapping("/rooms/{code}/word-race/learning/{gameId}")
    ResponseEntity<AdventureLearning.Summary> learningSummary(HttpServletRequest request, @PathVariable String code,
                                                              @PathVariable UUID gameId) {
        return ok(rooms.learningSummary(code, teachers.requireTeacher(request), gameId));
    }

    @PostMapping("/rooms/{code}/heartbeat")
    ResponseEntity<RoomView> teacherHeartbeat(HttpServletRequest request, @PathVariable String code) {
        OriginPolicy.require(request);
        return ok(rooms.heartbeat(code, teachers.requireTeacher(request), true));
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
        rooms.updateScreen(code, TeacherSessions.sessionId(request), body.gameId(), body.visible());
        return ok(Map.of("accepted", true));
    }

    @GetMapping("/rooms/{code}/images/{id}")
    ResponseEntity<FileSystemResource> image(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id) {
        rooms.requireRoundImage(code, TeacherSessions.sessionId(request), id);
        return LessonController.imageResponse(images.get(id));
    }

    @GetMapping("/rooms/{code}/images/objects/{asset}")
    ResponseEntity<FileSystemResource> objectImage(HttpServletRequest request, @PathVariable String code, @PathVariable String asset) {
        rooms.requireObjectImage(code, TeacherSessions.sessionId(request), asset);
        return LessonController.imageResponse(images.derivedObjectImage(asset));
    }

    @PostMapping("/rooms/{code}/join")
    ResponseEntity<RoomView> join(HttpServletRequest request, @PathVariable String code, @RequestBody JoinRequest body) {
        OriginPolicy.require(request);
        teachers.checkRoomEntry(request);
        rooms.requireKnownRoom(code);
        return ok(teachers.join(request, session -> rooms.join(code, session, body.avatar(), body.name(), body.pupilId())));
    }

    @PostMapping("/rooms/{code}/pupils")
    ResponseEntity<RoomView> assignPupils(HttpServletRequest request, @PathVariable String code, @RequestBody PupilsRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.assignPupils(code, teachers.requireTeacher(request), body.pupilIds()));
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
        teachers.checkRoomEntry(request);
        rooms.requireKnownRoom(code);
        jakarta.servlet.ServletRequest transport = request;
        while (transport instanceof jakarta.servlet.ServletRequestWrapper wrapper) transport = wrapper.getRequest();
        String source = transport.getRemoteAddr();
        return ok(teachers.join(request, session -> rooms.rejoin(code, session, source, body.code())));
    }

    @PostMapping("/rooms/{code}/commands")
    ResponseEntity<RoomView> command(HttpServletRequest request, @PathVariable String code,
                                    @RequestBody CommandRequest body) {
        OriginPolicy.require(request);
        if (body.command() == null) {
            throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
        }
        return ok(rooms.command(code, TeacherSessions.sessionId(request), body.command(), body.roundId(), body.attemptId(),
            Objects.toString(body.playerId(), body.avatar()), body.ok(), body.gameId(), body.tile(), body.openedCount(), body.mysteryVersion(),
            body.findAttempts(), Boolean.TRUE.equals(body.discardFind())));
    }

    @PostMapping("/rooms/{code}/buzz")
    ResponseEntity<RoomView> buzz(HttpServletRequest request, @PathVariable String code, @RequestBody BuzzRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.buzz(code, TeacherSessions.sessionId(request), body.gameId(), body.roundId(), body.attemptId(), body.mysteryVersion()));
    }

    @PostMapping("/rooms/{code}/mystery-answer")
    ResponseEntity<RoomView> mysteryAnswer(HttpServletRequest request, @PathVariable String code, @RequestBody MysteryAnswerRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.mysteryAnswer(code, TeacherSessions.sessionId(request), body.gameId(), body.roundId(), body.attemptId(),
            body.mysteryVersion(), body.option()));
    }

    record SpaceRequest(Boolean open) {}

    @PostMapping("/rooms/{code}/space")
    ResponseEntity<RoomView> openSpace(HttpServletRequest request, @PathVariable String code, @RequestBody SpaceRequest body) {
        OriginPolicy.require(request);
        if (body.open() == null) throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
        return ok(rooms.openSpace(code, TeacherSessions.sessionId(request), body.open()));
    }

    /** The child's own belongings, while the teacher keeps the space open. */
    @GetMapping("/rooms/{code}/my-space")
    ResponseEntity<Pupil> mySpace(HttpServletRequest request, @PathVariable String code) {
        return ok(pupils.get(rooms.spacePupil(code, TeacherSessions.sessionId(request), false)).forChild());
    }

    @PostMapping("/rooms/{code}/my-space")
    ResponseEntity<Pupil> saveMySpace(HttpServletRequest request, @PathVariable String code,
                                      @RequestBody PupilController.StateRequest body) {
        OriginPolicy.require(request);
        // The room is only asked who the child is; saving happens outside its lock, so a slow database never holds up the class.
        return ok(pupils.saveState(rooms.spacePupil(code, TeacherSessions.sessionId(request), true), body.revision(), body.state()).forChild());
    }

    record RewardRequest(UUID requestId) {}

    @PostMapping("/rooms/{code}/players/{playerId}/reward")
    ResponseEntity<RoomView> reward(HttpServletRequest request, @PathVariable String code, @PathVariable UUID playerId,
                                    @RequestBody RewardRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.reward(code, TeacherSessions.sessionId(request), playerId, body.requestId()));
    }

    @PostMapping("/rooms/{code}/wheel")
    ResponseEntity<RoomView> wheel(HttpServletRequest request, @PathVariable String code, @RequestBody WheelRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.wheel(code, TeacherSessions.sessionId(request), body.gameId(), body.roundId(), body.attemptId(),
            body.action(), body.playerId(), body.mark(), body.controlId()));
    }

    @GetMapping("/rooms/{code}/game")
    ResponseEntity<RoomService.GameConfiguration> gameConfiguration(HttpServletRequest request, @PathVariable String code) {
        return ok(rooms.gameConfiguration(code, TeacherSessions.sessionId(request)));
    }

    @GetMapping("/rooms/{code}/classification")
    ResponseEntity<VocabularyClassification.Summary> gameClassification(HttpServletRequest request, @PathVariable String code) {
        return ok(rooms.gameClassification(code, TeacherSessions.sessionId(request)));
    }

    @GetMapping("/scene-templates")
    ResponseEntity<List<SceneTemplate.Choice>> sceneTemplates(HttpServletRequest request) {
        teachers.requireTeacher(request);
        return ok(SceneTemplateRegistry.builtIn().available().stream().map(SceneTemplate::choice)
            .filter(choice -> choice.value() != null).toList());
    }

    @PostMapping("/scene-templates/find-preview")
    ResponseEntity<FindPreview> findPreview(HttpServletRequest request, @RequestBody FindPreviewRequest body) {
        OriginPolicy.require(request);
        String teacher = teachers.requireTeacher(request);
        GameDeck deck;
        if (body.curriculum() != null) {
            deck = curriculumDecks.prepare(body.curriculum(), GameDeck.Mode.FIND_OBJECTS, 2, null, false, false).deck();
        } else if (body.lessonId() != null) {
            deck = decks.build(lessons.get(body.lessonId()).draft(), GameDeck.Mode.FIND_OBJECTS, 2);
        } else if (body.roomCode() != null && body.gameId() != null) {
            var previous = rooms.gameSource(body.roomCode(), teacher, body.gameId());
            deck = decks.build(LessonDecks.normalize(new Lesson.Draft(previous.lessonName() != null ? previous.lessonName() : "Find the Objects",
                "", previous.deck().sourceCards())), GameDeck.Mode.FIND_OBJECTS, 2, null, false, previous.deck().vocabulary());
        } else {
            throw new RoomError(org.springframework.http.HttpStatus.BAD_REQUEST, "INVALID_REQUEST");
        }
        deck = deck.withFindSettings(body.settings());
        var plan = FindSceneResolver.prepare(deck, true);
        var words = new java.util.LinkedHashMap<String, String>();
        deck.cards().forEach(card -> words.put(card.picture().value(), card.word()));
        return ok(new FindPreview(plan.scenes(), words, deck.cards().size(), plan.fallback(), plan.proof()));
    }

    @PostMapping("/rooms/{code}/game")
    ResponseEntity<RoomView> changeGame(HttpServletRequest request, @PathVariable String code, @RequestBody ChangeGameRequest body) {
        OriginPolicy.require(request);
        if (body.curriculum() != null) teachers.requireTeacher(request);
        boolean unitOnly = Boolean.TRUE.equals(body.unitOnly());
        return ok(rooms.changeGame(code, TeacherSessions.sessionId(request), body.gameId(), unitOnly, previous -> {
            Boolean autoReveal = body.autoReveal() != null ? body.autoReveal() : previous.autoReveal();
            var curriculum = body.curriculum() != null ? body.curriculum()
                : body.lessonId() == null && (body.mode() == GameDeck.Mode.SENTENCE_FRAME || body.mode() == GameDeck.Mode.WORD_RACE)
                    ? previous.curriculum() : null;
            var raceSettings = body.raceSettings() != null ? body.raceSettings()
                : previous.deck().racePool() != null ? previous.deck().racePool().settings()
                : previous.deck().mode() == GameDeck.Mode.WORD_RACE ? WordRace.PICTURE_ONLY : WordRace.DEFAULT;
            var current = previous.curriculum();
            if (unitOnly && (body.curriculum() == null || current == null ||
                (current.curriculum().equals(curriculum.curriculum()) && java.util.Objects.equals(current.unit(), curriculum.unit())))) {
                throw new RoomError(BAD_REQUEST, "CURRICULUM_SELECTION");
            }
            if (curriculum != null) {
                var game = curriculumDecks.prepare(curriculum, body.mode(), body.choiceCount(), body.letters(),
                    body.introduceWords(), false, Boolean.TRUE.equals(body.allowDefaultImages()), body.sentence(), raceSettings);
                return new RoomService.GameSetup(game.deck().withMysterySettings(body.mystery()).withFindSettings(body.findObjects())
                    .withWheelSettings(body.wheel()), game.lessonName(), game.introduceWords(), curriculum, body.choiceCount(), body.raceQuestions(), autoReveal);
            }
            if (body.mode() == GameDeck.Mode.SENTENCE_FRAME && body.lessonId() == null && previous.deck().mode() == body.mode()
                && body.sentence() == null && SentenceBuilder.generated(previous.deck().questions().getFirst().options())) {
                return new RoomService.GameSetup(previous.deck(), previous.lessonName(),
                    body.introduceWords() && !previous.deck().introCards().isEmpty(), null, null, null, autoReveal);
            }
            if (body.mode() == GameDeck.Mode.FARM && body.lessonId() == null) {
                return new RoomService.GameSetup(GameDeck.prepare(GameDeck.Mode.FARM, null), null,
                    body.introduceWords(), null, null, null, autoReveal);
            }
            Lesson.Draft draft = body.lessonId() == null
                ? new Lesson.Draft(previous.lessonName() != null ? previous.lessonName()
                    : previous.deck().mode() == GameDeck.Mode.FARM ? "Farm Animals" : "Bài từ vựng", "", previous.deck().sourceCards())
                : lessons.get(body.lessonId()).draft();
            var normalized = LessonDecks.normalize(draft);
            var previousRace = previous.deck().racePool();
            var raceSource = body.lessonId() == null && previousRace != null && previousRace.source() != null
                ? previousRace.source() : WordRace.Source.lesson(body.lessonId());
            var game = (body.mode() == GameDeck.Mode.WORD_RACE && raceSettings != null
                ? decks.race(normalized, body.choiceCount(), raceSettings, List.of()).withRaceSource(raceSource)
                : body.mode() == GameDeck.Mode.SENTENCE_FRAME ? decks.sentenceGame(normalized, body.choiceCount(), body.sentence())
                : decks.build(normalized, body.mode(), body.choiceCount(), body.letters(),
                    Boolean.TRUE.equals(body.allowDefaultImages()), body.lessonId() == null ? previous.deck().vocabulary() : null))
                .withMysterySettings(body.mystery() == null && body.lessonId() == null
                    ? previous.deck().mysterySettings() : body.mystery()).withFindSettings(body.findObjects() == null && body.lessonId() == null
                    ? previous.deck().findSettings() : body.findObjects())
                .withWheelSettings(body.wheel() == null && body.lessonId() == null ? previous.deck().wheelSettings() : body.wheel());
            return new RoomService.GameSetup(game, draft.name(), body.introduceWords(), body.lessonId() == null ? previous.curriculum() : null,
                body.choiceCount(), body.raceQuestions(), autoReveal);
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

    @PostMapping("/rooms/{code}/find-image")
    ResponseEntity<RoomView> findImage(HttpServletRequest request, @PathVariable String code, @RequestBody FindImageRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.findImageFailure(code, TeacherSessions.sessionId(request), body.gameId(),
            body.roundId(), body.attemptId(), body.imageId()));
    }

    @PostMapping("/rooms/{code}/choices")
    ResponseEntity<RoomView> choose(HttpServletRequest request, @PathVariable String code,
                                   @RequestBody ChoiceRequest body) {
        OriginPolicy.require(request);
        return ok(rooms.choose(code, TeacherSessions.sessionId(request), body.roundId(), body.attemptId(), body.choice(),
            body.position(), body.step(), body.gameId()));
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
