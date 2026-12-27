package com.littleenglishquest;

import static com.littleenglishquest.RoomController.created;
import static com.littleenglishquest.RoomController.ok;
import static org.springframework.http.HttpStatus.BAD_REQUEST;

import jakarta.servlet.http.HttpServletRequest;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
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
@RequestMapping("/api/lessons")
class LessonController {
    record PlayRequest(Lesson.Draft draft, GameDeck.Mode mode, int choiceCount, String teacherName,
                       Boolean introduceWords, Boolean autoReview, Boolean oneToOne, MissingLetters.Settings letters,
                       Boolean allowDefaultImages, Long revision, MysteryGame.Settings mystery, FindObjects.Settings findObjects,
                       LuckyWheel.Settings wheel, SentenceBuilder.Settings sentence, Curriculum.Selection curriculum,
                       Integer raceQuestions, WordRace.Settings raceSettings, Boolean autoReveal, List<UUID> pupilIds) {}
    record RaceOptionsRequest(Curriculum.Selection curriculum, UUID lessonId, Lesson.Draft draft) {}
    record SentenceSource(UUID lessonId, Lesson.Draft draft) {}
    record UpdateRequest(Lesson.Draft draft, Long revision) {}
    record DeleteRequest(Long revision) {}
    record Preview(GameDeck.Mode mode, int totalRounds, RoomView.Round round, String answer,
                   String answerWord, String prompt, String answerMeaning, String answerPrompt,
                   Lesson.Picture answerPicture, MissingLetters.Settings lettersSettings, boolean usingDefaultImages,
                   RoomView.MysteryBoard mysteryBoard, WordRace.Type raceType) {}
    record PictureRequest(List<String> words) {}
    record ImageQualityRequest(List<UUID> ids, Boolean fingerprints) {}
    record ImageQuality(boolean lowResolution, boolean whitespace, String fingerprint) {}

    private final TeacherSessions teachers;
    private final LessonStore lessons;
    private final LessonImages images;
    private final LessonDecks decks;
    private final RoomService rooms;
    private final CurriculumDecks curriculumDecks;
    private final WebsiteSettingsStore website;

    LessonController(TeacherSessions teachers, LessonStore lessons, LessonImages images,
                     LessonDecks decks, RoomService rooms, WebsiteSettingsStore website, CurriculumDecks curriculumDecks) {
        this.teachers = teachers;
        this.lessons = lessons;
        this.images = images;
        this.decks = decks;
        this.curriculumDecks = curriculumDecks;
        this.rooms = rooms;
        this.website = website;
    }

    @GetMapping
    ResponseEntity<List<Lesson.Summary>> list(HttpServletRequest request) {
        teachers.requireTeacher(request);
        return ok(lessons.list());
    }

    @GetMapping("/{id}/classification")
    ResponseEntity<VocabularyClassification.Summary> classify(HttpServletRequest request, @PathVariable UUID id) {
        teachers.requireTeacher(request);
        return ok(VocabularyClassification.classify(VocabularyClassification.lesson(lessons.get(id).draft())));
    }

    @PostMapping
    ResponseEntity<Lesson> create(HttpServletRequest request, @RequestBody Lesson.Draft body) {
        requireTeacherMutation(request);
        DataMaintenance.requireGeneration(request);
        return created(lessons.create(decks.draft(body)));
    }

    @GetMapping("/{id}")
    ResponseEntity<Lesson> get(HttpServletRequest request, @PathVariable UUID id) {
        teachers.requireTeacher(request);
        return ok(lessons.get(id));
    }

    @PostMapping("/{id}")
    ResponseEntity<Lesson> update(HttpServletRequest request, @PathVariable UUID id, @RequestBody UpdateRequest body) {
        requireTeacherMutation(request);
        DataMaintenance.requireGeneration(request);
        lessons.requireRevision(id, body.revision());
        return ok(lessons.update(id, body.revision(), decks.draft(body.draft())));
    }

    @PostMapping("/{id}/duplicate")
    ResponseEntity<Lesson> duplicate(HttpServletRequest request, @PathVariable UUID id) {
        requireTeacherMutation(request);
        DataMaintenance.requireGeneration(request);
        return created(lessons.duplicate(id));
    }

    @PostMapping("/{id}/delete")
    ResponseEntity<Map<String, Boolean>> delete(HttpServletRequest request, @PathVariable UUID id,
                                               @RequestBody(required = false) DeleteRequest body) {
        requireTeacherMutation(request);
        DataMaintenance.requireGeneration(request);
        lessons.delete(id, body == null ? null : body.revision());
        return ok(Map.of("deleted", true));
    }

    @PostMapping("/sentence-modes")
    ResponseEntity<Map<String, Integer>> sentenceModes(HttpServletRequest request, @RequestBody SentenceSource body) {
        requireTeacherMutation(request);
        var draft = LessonDecks.normalize(body.lessonId() == null ? body.draft() : lessons.get(body.lessonId()).draft());
        var counts = new java.util.LinkedHashMap<String, Integer>();
        for (var kind : SentenceBuilder.Kind.values()) {
            int count;
            try {
                count = decks.sentenceGame(draft, 2, new SentenceBuilder.Settings(kind, List.of())).questions().size();
            } catch (Lesson.Invalid | RoomError invalid) {
                count = 0;
            }
            counts.put(kind.name().toLowerCase(java.util.Locale.ROOT), count);
        }
        return ok(counts);
    }

    private GameDeck buildPlayDeck(Lesson.Draft draft, PlayRequest body) {
        if (body.mode() == GameDeck.Mode.WORD_RACE)
            return decks.race(draft, body.choiceCount(), body.raceSettings() == null ? WordRace.DEFAULT : body.raceSettings(), List.of());
        return body.mode() == GameDeck.Mode.SENTENCE_FRAME ? decks.sentenceGame(draft, body.choiceCount(), body.sentence())
            : decks.build(draft, body.mode(), body.choiceCount(), body.letters(), Boolean.TRUE.equals(body.allowDefaultImages()));
    }

    @PostMapping("/word-race/options")
    Map<WordRace.Type, Integer> raceOptions(HttpServletRequest request, @RequestBody RaceOptionsRequest body) {
        requireTeacherMutation(request);
        var settings = WordRace.DEFAULT;
        if (body.curriculum() != null) return curriculumDecks.prepare(body.curriculum(), GameDeck.Mode.WORD_RACE, 4, null,
            false, false, false, null, settings).deck().racePool().counts();
        var draft = body.lessonId() == null ? body.draft() : lessons.get(body.lessonId()).draft();
        if (draft != null && draft.cards() != null && draft.cards().isEmpty()) return Map.of();
        return decks.race(LessonDecks.normalize(draft), 4, settings, List.of()).racePool().counts();
    }

    @PostMapping("/preview")
    ResponseEntity<Preview> preview(HttpServletRequest request, @RequestBody PlayRequest body) {
        requireTeacherMutation(request);
        var deck = (body.mode() == GameDeck.Mode.SENTENCE_FRAME || body.mode() == GameDeck.Mode.WORD_RACE) && body.curriculum() != null
            ? curriculumDecks.prepare(body.curriculum(), body.mode(), body.choiceCount(), null, false, false, false,
                body.sentence(), body.raceSettings()).deck()
            : buildPlayDeck(LessonDecks.normalize(body.draft()), body);
        if (deck.mode() == GameDeck.Mode.LUCKY_WHEEL) {
            var wheel = new LuckyWheel(deck.cards(), LuckyWheel.Settings.resolve(body.wheel()));
            var round = new RoomView.Round("preview", UUID.randomUUID(), 1, List.of(), null, null, null,
                null, null, false, null, null, null, wheel.preview());
            return ok(new Preview(deck.mode(), wheel.totalTurns, round, null, null, null, null, null, null, null, false, null, null));
        }
        if (deck.racePool() != null) {
            var order = deck.racePool().order(WordRace.length(body.raceQuestions()));
            var item = deck.racePool().items().get(order.getFirst());
            var question = item.question().shuffleOptions();
            return ok(new Preview(deck.mode(), order.size(), question.view("preview", UUID.randomUUID(), 1, false),
                question.answer(), question.answerWord(), question.prompt(), question.answerMeaning(), question.answerPrompt(),
                question.answerPicture(), null, false, null, item.type()));
        }
        var question = deck.questions().getFirst();
        var mysteryBoard = deck.mode() == GameDeck.Mode.GUESS_PICTURE
            ? deck.withMysterySettings(body.mystery() == null ? new MysteryGame.Settings(false, 3, 30) : body.mystery()).mysteryFor(question).board : null;
        return ok(new Preview(deck.mode(), deck.questions().size(), question.view("preview", UUID.randomUUID(), 1, false),
            question.answer(), question.answerWord(), question.prompt(), question.answerMeaning(),
            question.answerPrompt(), question.answerPicture(), deck.lettersSettings(), deck.usesDefaultImages(), mysteryBoard, null));
    }

    @PostMapping("/{id}/rooms")
    ResponseEntity<RoomView> createRoom(HttpServletRequest request, @PathVariable UUID id, @RequestBody PlayRequest body) {
        String teacher = requireTeacherMutation(request);
        String teacherName = RoomService.normalizeName(body.teacherName());
        if (body.draft() != null) {
            DataMaintenance.requireGeneration(request);
            lessons.requireRevision(id, body.revision());
        }
        var draft = LessonDecks.normalize(body.draft() == null ? lessons.get(id).draft() : body.draft());
        var deck = buildPlayDeck(draft, body).withRaceSource(WordRace.Source.lesson(id))
            .withMysterySettings(body.mystery()).withFindSettings(body.findObjects()).withWheelSettings(body.wheel());
        var site = website.get();
        boolean oneToOne = Boolean.TRUE.equals(body.oneToOne());
        if (oneToOne && deck.mode() == GameDeck.Mode.RELAY) throw new RoomError(BAD_REQUEST, "RELAY_NEEDS_PLAYERS");
        if (body.draft() != null) {
            lessons.update(id, body.revision(), draft);
        }
        return created(rooms.create(teacher, new RoomService.GameSetup(deck, draft.name(), Boolean.TRUE.equals(body.introduceWords()),
            null, deck.mode() == GameDeck.Mode.WORD_RACE ? body.choiceCount() : null, body.raceQuestions(), body.autoReveal()),
            teacherName, oneToOne || deck.mode() == GameDeck.Mode.WORD_RACE,
            !site.reduceMotion(), site.look(), site.sound(), body.pupilIds()));
    }

    @PostMapping("/images")
    ResponseEntity<Lesson.Picture> upload(HttpServletRequest request, @RequestParam("image") MultipartFile image) {
        requireTeacherMutation(request);
        return created(images.upload(image));
    }

    @PostMapping("/images/mystery-quality")
    ResponseEntity<Map<UUID, ImageQuality>> mysteryQuality(HttpServletRequest request, @RequestBody ImageQualityRequest body) {
        requireTeacherMutation(request);
        images.prefetch(imageIds(body));
        var result = new java.util.LinkedHashMap<UUID, ImageQuality>();
        imageIds(body).forEach(id -> {
            var analysis = images.mysteryAnalysis(id);
            if (analysis != null) result.put(id, new ImageQuality(analysis.quality.lowResolution(), analysis.quality.whitespace(),
                Boolean.TRUE.equals(body.fingerprints()) ? images.fingerprint(id) : null));
        });
        return ok(result);
    }

    @PostMapping("/images/objects")
    ResponseEntity<Map<UUID, ObjectImageCache.Asset>> objectImages(HttpServletRequest request, @RequestBody ImageQualityRequest body) {
        requireTeacherMutation(request);
        images.prefetch(imageIds(body));
        var result = new java.util.LinkedHashMap<UUID, ObjectImageCache.Asset>();
        for (UUID id : imageIds(body)) {
            try {
                result.put(id, images.objectImage(id, images.fingerprint(id)));
            } catch (RoomError unavailable) {
                result.put(id, new ObjectImageCache.Asset(ObjectImage.Status.FAILED, null));
            }
        }
        return ok(result);
    }

    private static List<UUID> imageIds(ImageQualityRequest body) {
        if (body.ids() == null || body.ids().size() > LessonDecks.MAX_CARDS || body.ids().stream().anyMatch(java.util.Objects::isNull)) {
            throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
        }
        return body.ids().stream().distinct().toList();
    }

    @PostMapping("/excel")
    ResponseEntity<List<LessonExcel.Row>> excel(HttpServletRequest request, @RequestParam("workbook") MultipartFile workbook) {
        requireTeacherMutation(request);
        return ok(LessonExcel.read(workbook));
    }

    @PostMapping("/picture-suggestions")
    ResponseEntity<Map<String, Lesson.Picture>> suggestPictures(HttpServletRequest request, @RequestBody PictureRequest body) {
        requireTeacherMutation(request);
        if (body.words() == null || body.words().size() > LessonDecks.MAX_CARDS
            || body.words().stream().anyMatch(word -> word == null || word.length() > 100)) {
            throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
        }
        return ok(lessons.pictureSuggestions(body.words()));
    }

    @GetMapping("/images/metadata")
    ResponseEntity<Map<UUID, ImageMetadata>> imageMetadata(HttpServletRequest request, @RequestParam List<UUID> ids) {
        teachers.requireTeacher(request);
        if (ids.isEmpty() || ids.size() > 40 || ids.stream().anyMatch(java.util.Objects::isNull)) {
            throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
        }
        images.prefetch(ids);
        var result = new java.util.LinkedHashMap<UUID, ImageMetadata>();
        ids.stream().distinct().forEach(id -> result.put(id, images.metadata(id)));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
    }

    @GetMapping("/images/{id}")
    ResponseEntity<FileSystemResource> image(HttpServletRequest request, @PathVariable UUID id) {
        teachers.requireTeacher(request);
        return imageResponse(images.get(id));
    }

    @GetMapping("/images/objects/{asset}")
    ResponseEntity<FileSystemResource> objectImage(HttpServletRequest request, @PathVariable String asset) {
        teachers.requireTeacher(request);
        return imageResponse(images.derivedObjectImage(asset));
    }

    private String requireTeacherMutation(HttpServletRequest request) {
        OriginPolicy.require(request);
        return teachers.requireTeacher(request);
    }

    // An image id or derived key always names the same bytes. Only the browser that was allowed to load it keeps a copy.
    static ResponseEntity<FileSystemResource> imageResponse(Path path) {
        return imageResponse(path, CacheControl.maxAge(java.time.Duration.ofDays(7)).cachePrivate().immutable());
    }

    static ResponseEntity<FileSystemResource> imageResponse(Path path, CacheControl caching) {
        return ResponseEntity.ok().cacheControl(caching).contentType(MediaType.IMAGE_PNG)
            .header("X-Content-Type-Options", "nosniff").body(new FileSystemResource(path));
    }
}
