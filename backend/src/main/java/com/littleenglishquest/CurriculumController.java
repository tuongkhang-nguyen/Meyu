package com.littleenglishquest;

import static com.littleenglishquest.RoomController.created;
import static com.littleenglishquest.RoomController.ok;
import static org.springframework.http.HttpStatus.CONFLICT;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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
@RequestMapping("/api/curricula")
class CurriculumController {
    private static final String PENDING = CurriculumController.class.getName() + ".pending";
    record Pending(UUID token, Curriculum.Book book, String generation) {}
    record ImportPreview(UUID token, String title, Map<String, CurriculumExcel.Count> counts,
                         List<CurriculumExcel.Addition> additions, List<CurriculumExcel.Change> changes) {}
    record Confirm(UUID token) {}
    record MetadataImport(UUID token, List<CurriculumExcel.Change> changes, List<Curriculum.Issue> skipped) {}
    record Revision(long revision) {}
    record PlayRequest(Curriculum.Selection selection, GameDeck.Mode mode, int choiceCount, String teacherName,
                       boolean introduceWords, Boolean autoReview, boolean oneToOne, MissingLetters.Settings letters,
                       Boolean allowDefaultImages, MysteryGame.Settings mystery, FindObjects.Settings findObjects, LuckyWheel.Settings wheel,
                       SentenceBuilder.Settings sentence, Integer raceQuestions, WordRace.Settings raceSettings, Boolean autoReveal, List<UUID> pupilIds) {}

    private final TeacherSessions teachers;
    private final CurriculumStore curricula;
    private final CurriculumDecks decks;
    private final RoomService rooms;
    private final WebsiteSettingsStore website;

    CurriculumController(TeacherSessions teachers, CurriculumStore curricula, CurriculumDecks decks,
                         RoomService rooms, WebsiteSettingsStore website) {
        this.teachers = teachers;
        this.curricula = curricula;
        this.decks = decks;
        this.rooms = rooms;
        this.website = website;
    }

    @GetMapping
    ResponseEntity<List<CurriculumStore.Summary>> list(HttpServletRequest request) {
        teachers.requireTeacher(request);
        return ok(curricula.list());
    }

    @GetMapping("/schema")
    ResponseEntity<Map<String, Object>> schema(HttpServletRequest request) {
        teachers.requireTeacher(request);
        return ok(Map.of("sheets", Curriculum.SCHEMA, "sources", CurriculumDecks.SOURCES));
    }

    @PostMapping("/sentence-preview")
    ResponseEntity<SentenceBuilder.Preview> sentencePreview(HttpServletRequest request, @RequestBody Curriculum.Selection selection) {
        requireMutation(request);
        return ok(decks.previewSentences(selection));
    }

    @PostMapping("/classification")
    ResponseEntity<VocabularyClassification.Summary> classify(HttpServletRequest request, @RequestBody Curriculum.Selection selection) {
        OriginPolicy.require(request);
        teachers.requireTeacher(request);
        return ok(decks.classify(selection));
    }

    @GetMapping("/{code}")
    ResponseEntity<Curriculum.Book> get(HttpServletRequest request, @PathVariable String code) {
        teachers.requireTeacher(request);
        return ok(curricula.get(code));
    }

    @PostMapping
    ResponseEntity<Curriculum.Book> save(HttpServletRequest request, @RequestBody Curriculum.Book book) {
        requireMutation(request);
        DataMaintenance.requireGeneration(request);
        return ok(curricula.save(book));
    }

    @PostMapping("/{code}/delete")
    ResponseEntity<Map<String, Boolean>> delete(HttpServletRequest request, @PathVariable String code, @RequestBody Revision revision) {
        requireMutation(request);
        DataMaintenance.requireGeneration(request);
        curricula.delete(code, revision.revision());
        return ok(Map.of("deleted", true));
    }

    @GetMapping("/images")
    ResponseEntity<List<CurriculumStore.Asset>> images(HttpServletRequest request, @RequestParam(required = false) List<String> keys) {
        teachers.requireTeacher(request);
        return ok(keys == null ? curricula.assets() : curricula.referencedAssets(keys));
    }

    @PostMapping("/images")
    ResponseEntity<CurriculumStore.Asset> upload(HttpServletRequest request, @RequestParam("image") MultipartFile file,
        @RequestParam(defaultValue = "") String key, @RequestParam String name, @RequestParam(defaultValue = "") String tags) {
        requireMutation(request);
        return created(curricula.upload(key, name, tags, file));
    }

    @GetMapping("/template")
    ResponseEntity<byte[]> template(HttpServletRequest request) {
        teachers.requireTeacher(request);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .header("Content-Disposition", "attachment; filename=giao-trinh-mau.xlsx")
            .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
            .body(CurriculumExcel.template());
    }

    @PostMapping("/import/preview")
    ResponseEntity<ImportPreview> preview(HttpServletRequest request, @RequestParam("workbook") MultipartFile file) {
        requireMutation(request);
        String generation = DataMaintenance.requireGeneration(request);
        var session = request.getSession();
        session.removeAttribute(PENDING);
        var imported = CurriculumExcel.read(file);
        var preview = CurriculumExcel.merge(imported, curricula.find(imported.book().code()));
        UUID token = UUID.randomUUID();
        curricula.validateImageReferences(preview.book());
        session.setAttribute(PENDING, new Pending(token, preview.book(), generation));
        return ok(new ImportPreview(token, preview.book().info().get("title"), preview.counts(), preview.additions(), preview.changes()));
    }

    @PostMapping("/{code}/pdf-metadata/preview")
    MetadataImport pdfMetadata(HttpServletRequest request, @PathVariable String code,
            @RequestParam("workbook") MultipartFile file, @RequestParam(required = false) String fingerprint) {
        requireMutation(request);
        String generation = DataMaintenance.requireGeneration(request);
        var session = request.getSession();
        session.removeAttribute(PENDING);
        var result = CurriculumExcel.metadata(file, curricula.get(code), fingerprint);
        UUID token = UUID.randomUUID();
        curricula.validateImageReferences(result.book());
        session.setAttribute(PENDING, new Pending(token, result.book(), generation));
        return new MetadataImport(token, result.changes(), result.skipped());
    }

    @PostMapping("/import/commit")
    ResponseEntity<Curriculum.Book> commit(HttpServletRequest request, @RequestBody Confirm confirm) {
        requireMutation(request);
        String generation = DataMaintenance.requireGeneration(request);
        var session = request.getSession();
        synchronized (session) {
            if (!(session.getAttribute(PENDING) instanceof Pending pending) || !pending.token().equals(confirm.token())) {
                throw new RoomError(CONFLICT, "CURRICULUM_PREVIEW_REQUIRED");
            }
            if (!pending.generation().equals(generation)) {
                session.removeAttribute(PENDING);
                throw DataMaintenance.generationConflict();
            }
            var book = curricula.save(pending.book());
            session.removeAttribute(PENDING);
            return ok(book);
        }
    }

    @PostMapping("/rooms")
    ResponseEntity<RoomView> room(HttpServletRequest request, @RequestBody PlayRequest body) {
        String teacher = requireMutation(request);
        var game = decks.prepare(body.selection(), body.mode(), body.choiceCount(), body.letters(), body.introduceWords(),
            false, Boolean.TRUE.equals(body.allowDefaultImages()), body.sentence(), body.raceSettings());
        var site = website.get();
        if (body.oneToOne() && game.deck().mode() == GameDeck.Mode.RELAY) {
            throw new RoomError(org.springframework.http.HttpStatus.BAD_REQUEST, "RELAY_NEEDS_PLAYERS");
        }
        return created(rooms.create(teacher, new RoomService.GameSetup(game.deck().withMysterySettings(body.mystery()).withFindSettings(body.findObjects())
            .withWheelSettings(body.wheel()), game.lessonName(), game.introduceWords(), body.selection(), body.choiceCount(),
            body.raceQuestions(), body.autoReveal()), body.teacherName(), body.oneToOne() || body.mode() == GameDeck.Mode.WORD_RACE, !site.reduceMotion(), site.look(), site.sound(), body.pupilIds()));
    }

    private String requireMutation(HttpServletRequest request) {
        OriginPolicy.require(request);
        return teachers.requireTeacher(request);
    }
}
