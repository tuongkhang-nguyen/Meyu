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
                       Boolean introduceWords, Boolean autoReview) {}
    record Preview(GameDeck.Mode mode, int totalRounds, RoomView.Round round, String answer,
                   String answerWord, String prompt, String answerMeaning, String answerPrompt,
                   Lesson.Picture answerPicture) {}
    record PictureRequest(List<String> words) {}

    private final TeacherSessions teachers;
    private final LessonStore lessons;
    private final LessonImages images;
    private final LessonDecks decks;
    private final RoomService rooms;

    LessonController(TeacherSessions teachers, LessonStore lessons, LessonImages images,
                     LessonDecks decks, RoomService rooms) {
        this.teachers = teachers;
        this.lessons = lessons;
        this.images = images;
        this.decks = decks;
        this.rooms = rooms;
    }

    @GetMapping
    ResponseEntity<List<Lesson.Summary>> list(HttpServletRequest request) {
        teachers.requireTeacher(request);
        return ok(lessons.list());
    }

    @PostMapping
    ResponseEntity<Lesson> create(HttpServletRequest request, @RequestBody Lesson.Draft body) {
        requireTeacherMutation(request);
        return created(lessons.create(decks.draft(body)));
    }

    @GetMapping("/{id}")
    ResponseEntity<Lesson> get(HttpServletRequest request, @PathVariable UUID id) {
        teachers.requireTeacher(request);
        return ok(lessons.get(id));
    }

    @PostMapping("/{id}")
    ResponseEntity<Lesson> update(HttpServletRequest request, @PathVariable UUID id, @RequestBody Lesson.Draft body) {
        requireTeacherMutation(request);
        return ok(lessons.update(id, decks.draft(body)));
    }

    @PostMapping("/{id}/duplicate")
    ResponseEntity<Lesson> duplicate(HttpServletRequest request, @PathVariable UUID id) {
        requireTeacherMutation(request);
        return created(lessons.duplicate(id));
    }

    @PostMapping("/{id}/delete")
    ResponseEntity<Map<String, Boolean>> delete(HttpServletRequest request, @PathVariable UUID id) {
        requireTeacherMutation(request);
        lessons.delete(id);
        return ok(Map.of("deleted", true));
    }

    @PostMapping("/preview")
    ResponseEntity<Preview> preview(HttpServletRequest request, @RequestBody PlayRequest body) {
        requireTeacherMutation(request);
        var deck = decks.build(decks.draft(body.draft()), body.mode(), body.choiceCount());
        var question = deck.questions().getFirst();
        return ok(new Preview(deck.mode(), deck.questions().size(), question.view("preview", UUID.randomUUID(), 1, false),
            question.answer(), question.answerWord(), question.prompt(), question.answerMeaning(),
            question.answerPrompt(), question.answerPicture()));
    }

    @PostMapping("/{id}/rooms")
    ResponseEntity<RoomView> createRoom(HttpServletRequest request, @PathVariable UUID id, @RequestBody PlayRequest body) {
        String teacher = requireTeacherMutation(request);
        String teacherName = RoomService.normalizeName(body.teacherName());
        var draft = decks.draft(body.draft() == null ? lessons.get(id).draft() : body.draft());
        var deck = decks.build(draft, body.mode(), body.choiceCount());
        if (body.draft() != null) {
            lessons.update(id, draft);
        }
        return created(rooms.create(teacher, deck, draft.name(), teacherName, Boolean.TRUE.equals(body.introduceWords()),
            Boolean.TRUE.equals(body.autoReview())));
    }

    @PostMapping("/images")
    ResponseEntity<Lesson.Picture> upload(HttpServletRequest request, @RequestParam("image") MultipartFile image) {
        requireTeacherMutation(request);
        return created(images.upload(image));
    }

    @PostMapping("/excel")
    ResponseEntity<List<LessonExcel.Row>> excel(HttpServletRequest request, @RequestParam("workbook") MultipartFile workbook) {
        requireTeacherMutation(request);
        return ok(LessonExcel.read(workbook));
    }

    @PostMapping("/picture-suggestions")
    ResponseEntity<Map<String, Lesson.Picture>> suggestPictures(HttpServletRequest request, @RequestBody PictureRequest body) {
        requireTeacherMutation(request);
        if (body.words() == null || body.words().size() > 30
            || body.words().stream().anyMatch(word -> word == null || word.length() > 100)) {
            throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
        }
        return ok(lessons.pictureSuggestions(body.words()));
    }

    @GetMapping("/images/{id}")
    ResponseEntity<FileSystemResource> image(HttpServletRequest request, @PathVariable UUID id) {
        teachers.requireTeacher(request);
        return imageResponse(images.get(id));
    }

    private String requireTeacherMutation(HttpServletRequest request) {
        OriginPolicy.require(request);
        return teachers.requireTeacher(request);
    }

    static ResponseEntity<FileSystemResource> imageResponse(Path path) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_PNG)
            .header("X-Content-Type-Options", "nosniff").body(new FileSystemResource(path));
    }
}
