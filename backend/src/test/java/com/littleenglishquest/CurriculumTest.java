package com.littleenglishquest;

import static com.littleenglishquest.Curriculum.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Path;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.json.JsonMapper;

class CurriculumTest {
    @TempDir Path storage;
    private final JsonMapper json = JsonMapper.builder().findAndAddModules().build();

    @Test
    void importRequiresTeacherAndConfirmationForThePreviewedRevision() throws Exception {
        String api = "/api/curricula";
        var store = store();
        var maintenance = new DataMaintenance(storage.toString());
        String header = DataMaintenance.GENERATION_HEADER;
        var teachers = new TeacherSessions("test-library-code", false, "127.0.0.1", "none", Clock.systemUTC());
        var mvc = MockMvcBuilders.standaloneSetup(new CurriculumController(teachers, store, null, null, null))
            .setControllerAdvice(new ApiErrors()).addFilters(maintenance).build();
        var request = new MockHttpServletRequest();
        var session = new MockHttpSession();
        request.setSession(session);
        teachers.unlock(request, "test-library-code");
        var template = mvc.perform(get(api + "/template").session(session))
            .andExpect(status().isOk()).andExpect(header().string("Content-Disposition", "attachment; filename=giao-trinh-mau.xlsx"))
            .andExpect(content().contentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
            .andReturn().getResponse().getContentAsByteArray();
        validateTemplateFormatting(template);
        var file = workbook(fixture());
        mvc.perform(multipart(api + "/import/preview").file(file).header("Origin", "http://localhost"))
            .andExpect(status().isForbidden());
        mvc.perform(multipart(api + "/import/preview").file(file).session(session).header("Origin", "http://localhost"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STORAGE_GENERATION_CONFLICT"));
        mvc.perform(multipart(api + "/import/preview").file(file).session(session).header("Origin", "http://localhost")
            .header(header, maintenance.generation())).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.issues[0].column").value("image_key"));
        store.upload("red-umbrella", "Umbrella", "", picture());
        var validPreview = mvc.perform(multipart(api + "/import/preview").file(file).session(session).header("Origin", "http://localhost")
            .header(header, maintenance.generation()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.counts.Vocabulary.added").value(1))
            .andExpect(jsonPath("$.additions").isArray()).andReturn();
        assertTrue(store.list().isEmpty());
        String token = json.readTree(validPreview.getResponse().getContentAsByteArray()).get("token").asString();
        byte[] confirmation = json.writeValueAsBytes(Map.of("token", token));
        var write = maintenance.lock.writeLock();
        write.lock();
        try { maintenance.rotateGeneration(); }
        finally { write.unlock(); }
        mvc.perform(post(api + "/import/commit").session(session).header("Origin", "http://localhost")
            .header(header, maintenance.generation()).contentType(MediaType.APPLICATION_JSON).content(confirmation))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STORAGE_GENERATION_CONFLICT"));
        assertTrue(store.list().isEmpty());
        var fresh = mvc.perform(multipart(api + "/import/preview").file(file).session(session).header("Origin", "http://localhost")
            .header(header, maintenance.generation())).andExpect(status().isOk()).andReturn();
        confirmation = json.writeValueAsBytes(Map.of("token", json.readTree(fresh.getResponse().getContentAsByteArray()).get("token").asString()));
        mvc.perform(post(api + "/import/commit").session(session).header("Origin", "http://localhost")
            .header(header, maintenance.generation())
            .contentType(MediaType.APPLICATION_JSON).content(confirmation)).andExpect(status().isOk())
            .andExpect(jsonPath("$.info.fields.curriculum_code").value("demo"));
        mvc.perform(post(api + "/import/commit").session(session).header("Origin", "http://localhost")
            .header(header, maintenance.generation())
            .contentType(MediaType.APPLICATION_JSON).content(confirmation)).andExpect(status().isConflict());
        assertEquals(1, store.get("demo").rows("Vocabulary").size());
    }

    @Test
    void previewAddsAndUpdatesWithoutDuplicateRowsOrRemovingTeacherData() throws Exception {
        var store = store();
        var image = store.upload("red-umbrella", "Ô đỏ", "mưa", picture());
        var file = workbook(fixture());
        var preview = CurriculumExcel.merge(CurriculumExcel.read(file), null);
        assertEquals(new CurriculumExcel.Count(1, 0), preview.counts().get("Vocabulary"));
        assertEquals(List.of("words", "words2"), preview.book().rows("Vocabulary").getFirst().lessons());
        assertTrue(store.list().isEmpty());
        var book = store.save(preview.book());
        assertEquals(2, store.list().getFirst().unitCount());

        var altered = fixture();
        altered.put("Vocabulary", List.of(List.of("umbrella", "words", "umbrella", "Cái dù", "", "", "other-art", "")));
        altered.remove("Phonics");
        altered.remove("Sentences");
        var next = CurriculumExcel.merge(CurriculumExcel.read(workbook(altered)), store().get("demo"));
        assertEquals(new CurriculumExcel.Count(0, 1), next.counts().get("Vocabulary"));
        assertTrue(next.changes().contains(new CurriculumExcel.Change("Vocabulary", "umbrella", "meaning", "Cái ô", "Cái dù")));
        assertEquals("Cái ô", store.get("demo").rows("Vocabulary").getFirst().get("meaning"));
        var saved = store.save(next.book());
        assertEquals(saved, store().get("demo"));
        assertEquals(1, saved.rows("Phonics").size());
        assertEquals(1, saved.rows("Sentences").size());
        assertEquals(List.of("words", "words2"), saved.rows("Vocabulary").getFirst().lessons());
        assertEquals(image.id().toString(), store.picture("red-umbrella", store.uploadedImageIds()).value());
        assertEquals("red-umbrella", saved.rows("Vocabulary").getFirst().get("image_key"));
        assertEquals(List.of(image), store().assets());
        var repeated = CurriculumExcel.merge(CurriculumExcel.read(workbook(altered)), saved);
        assertEquals(new CurriculumExcel.Count(0, 0), repeated.counts().get("Vocabulary"));
        assertEquals(saved, store.save(repeated.book()));
        assertEquals("CURRICULUM_CHANGED", assertThrows(RoomError.class, () -> store.save(book)).code);
    }

    @Test
    void missingFileInImageIndexCannotBeCommitted() throws Exception {
        var store = store();
        java.nio.file.Files.write(storage.resolve("curriculum-images.json"), json.writeValueAsBytes(
            new CurriculumStore.Assets(List.of(new CurriculumStore.Asset("red-umbrella", "Umbrella", "", java.util.UUID.randomUUID())))));
        var book = CurriculumExcel.merge(CurriculumExcel.read(workbook(fixture())), null).book();
        var invalid = assertThrows(Invalid.class, () -> store.save(book));
        assertEquals("id", invalid.issues.getFirst().column());
        assertTrue(store.list().isEmpty());
    }

    @Test
    void validationPointsAtMissingLinksAndConflictingRows() {
        var invalid = fixture();
        invalid.put("Vocabulary", List.of(
            List.of("umbrella", "words", "umbrella"),
            List.of("umbrella", "missingLesson", "umbrella")));
        var error = assertThrows(Invalid.class, () -> CurriculumExcel.merge(CurriculumExcel.read(workbook(invalid)), null));
        assertTrue(error.issues.stream().anyMatch(issue -> issue.sheet().equals("Vocabulary") && issue.row() == 3
            && issue.column().equals("lesson_code")));
        invalid.put("Vocabulary", List.of(
            List.of("umbrella", "words", "umbrella"),
            List.of("umbrella", "words", "pencil")));
        error = assertThrows(Invalid.class, () -> CurriculumExcel.read(workbook(invalid)));
        assertTrue(error.issues.stream().anyMatch(issue -> issue.sheet().equals("Vocabulary") && issue.row() == 3
            && issue.column().equals("vocabulary_code")));
        var missing = assertThrows(Invalid.class, () -> CurriculumExcel.read(new MockMultipartFile("workbook", "template.xlsx",
            "application/octet-stream", CurriculumExcel.template())));
        assertEquals(1, missing.issues.size());
        assertEquals("Curriculum", missing.issues.getFirst().sheet());
        assertEquals("file", assertThrows(Invalid.class, () -> CurriculumExcel.read(new MockMultipartFile("workbook",
            "wrong.xlsx", "application/octet-stream", new byte[]{1, 2, 3}))).issues.getFirst().column());
    }

    @Test
    void buildsFromLessonsAndItemsAndRetainsADeckAfterLibraryEdits() throws Exception {
        var images = new LessonImages(storage.toString());
        var store = store();
        var adapter = new CurriculumDecks(store, new LessonDecks(images));
        store.upload("red-umbrella", "Ô", "mưa", picture());
        var book = store.save(CurriculumExcel.merge(CurriculumExcel.read(workbook(fixture())), null).book());
        var all = new Selection("demo", "weather", List.of(), List.of());
        var deck = adapter.prepare(all, GameDeck.Mode.MISSING_LETTERS, 2, null, false, false).deck();
        assertEquals(List.of("umbrella"), deck.sourceCards().stream().map(Lesson.Card::word).toList());
        assertNotNull(deck.sourceCards().getFirst().picture());
        var phonics = new Selection("demo", "weather", List.of("phonics", "words"), List.of(new Ref("Phonics", "sun")));
        var phonicsDeck = adapter.prepare(phonics, GameDeck.Mode.MISSING_LETTERS, 2, null, false, false).deck();
        assertEquals("sun", phonicsDeck.sourceCards().getFirst().word());
        assertNull(phonicsDeck.sourceCards().getFirst().picture());
        assertEquals("CURRICULUM_SELECTION", assertThrows(RoomError.class,
            () -> adapter.prepare(phonics, GameDeck.Mode.LISTEN_PICTURE, 2, null, false, false)).code);
        var invalidUnit = new Selection("demo", "weather", List.of("words2"), List.of());
        assertThrows(RoomError.class, () -> adapter.prepare(invalidUnit, GameDeck.Mode.MISSING_LETTERS, 2, null, false, false));
        var tables = new LinkedHashMap<>(book.tables());
        tables.put("Lessons", List.of());
        assertThrows(Invalid.class, () -> store.save(new Book(book.revision(), book.info(), tables)));
        store.delete("demo", book.revision());
        assertTrue(store.list().isEmpty());
        assertEquals("umbrella", deck.sourceCards().getFirst().word());
        assertEquals(1, store.assets().size());
    }

    @Test
    void sentenceModesResolveUnitLessonsAndNormalizeImportedRows() throws Exception {
        var store = store();
        store.upload("red-umbrella", "Umbrella", "", picture());
        var data = fixture();
        data.put("Grammar", List.of(
            List.of("objects", "phonics", "Tên đồ vật", "What’s this? / It’s a ...", "", "It’s a folder."),
            List.of("possession", "phonics", "Sở hữu", "my / your", "", "This is my kite."),
            List.of("name", "phonics", "Hỏi tên", "What’s your name? / My name’s ...", "", "My name’s Lucy."),
            List.of("outside", "words2", "Ngoài chủ đề", "It’s a ...", "", "It’s a book.")));
        data.put("Sentences", List.of(
            List.of("folder", "phonics", "objects", "What’s this?", "It’s a folder.", "", "Đây là cái gì? Đó là bìa tài liệu."),
            List.of("ruler", "phonics", "objects", "What’s this?", "It’s a ruler.", "", "Đó là một cây thước."),
            List.of("pencil", "phonics", "objects", "It’s a ___.", "pencil", "", "Đó là một cây bút chì."),
            List.of("kite", "phonics", "possession", "This is ___ kite.", "my", "", "Đây là diều của con."),
            List.of("ball", "phonics", "possession", "This is ___ ball.", "your", "", "Đây là quả bóng của bạn."),
            List.of("age", "phonics", "", "How old are you?", "I’m six.", "", "Con bao nhiêu tuổi?"),
            List.of("name", "phonics", "name", "What’s your name?", "My name’s Ben.", "My name is Ben.", "")));
        store.save(CurriculumExcel.merge(CurriculumExcel.read(workbook(data)), null).book());
        var adapter = new CurriculumDecks(store, new LessonDecks(new LessonImages(storage.toString())));
        var unit = new Selection("demo", "weather", List.of(), List.of());
        var vocabularyLesson = new Selection("demo", "weather", List.of("words"), List.of());
        var preview = adapter.previewSentences(unit);
        assertEquals(preview, adapter.previewSentences(vocabularyLesson));
        assertEquals(7, preview.fill().size());
        assertEquals(8, preview.order().size());
        assertEquals("Đó là bìa tài liệu.", preview.fill().getFirst().meaning());
        assertEquals("It\u0027s a pencil.", preview.fill().get(2).sentence());
        assertEquals("This is ___ kite.", preview.fill().get(3).frame());
        assertEquals("my", preview.fill().get(3).word());
        assertEquals("your", preview.fill().get(4).word());
        assertTrue(preview.fill().stream().anyMatch(item -> item.sentence().equals("My name\u0027s Ben.") && item.meaning().startsWith("Tên con là Ben")));
        assertTrue(preview.order().stream().anyMatch(item -> item.sentence().equals("I\u0027m six.") && item.meaning().isEmpty()));
        assertTrue(preview.order().stream().anyMatch(item -> item.sentence().equals("My name\u0027s Ben.")));
        var adventure = adapter.prepare(unit, GameDeck.Mode.WORD_RACE, 4, null, false, false, false, null,
            new WordRace.Settings(WordRace.Mode.MIXED, null, WordRace.Gameplay.ADVENTURE)).deck();
        assertEquals(new Ref("Grammar", "possession"),
            adventure.racePool().source().sentences().get(preview.fill().get(3).id()));
        for (var kind : SentenceBuilder.Kind.values()) {
            var deck = adapter.prepare(vocabularyLesson, GameDeck.Mode.SENTENCE_FRAME, 2, null, false, false, false,
                new SentenceBuilder.Settings(kind, List.of())).deck();
            assertEquals(kind == SentenceBuilder.Kind.FILL ? 7 : 8, deck.questions().size());
        }
    }

    @Test
    void sentenceRulesKeepPositionBlanksAndExpandWithUnitVocabulary() throws Exception {
        var data = fixture();
        data.put("Vocabulary", List.of(
            List.of("ball", "words", "ball", "quả bóng"), List.of("teddy", "words", "teddy", "gấu bông"),
            List.of("slide", "words", "slide", "cầu trượt"), List.of("tree", "words", "tree", "cái cây"),
            List.of("net", "words", "net", "lưới"), List.of("seesaw", "words", "seesaw", "bập bênh"),
            List.of("swing", "words", "swing", "xích đu")));
        data.put("Grammar", List.of(
            List.of("where", "phonics", "Hỏi vị trí", "Where’s the ...? / It’s ...", "", "It is on the slide."),
            List.of("position", "phonics", "Giới từ vị trí", "in / on / under", "", "The ball is under the tree.")));
        data.put("Sentences", List.of(
            List.of("kite", "phonics", "where", "Where’s the kite?", "It is on the slide.", "", "Nó ở trên cầu trượt."),
            List.of("tree", "phonics", "position", "The ball is ___ the tree.", "under", "", "Quả bóng ở dưới cái cây."),
            List.of("net", "phonics", "position", "The ball is ___ the net.", "in", "", "Quả bóng ở trong lưới."),
            List.of("seesaw", "phonics", "position", "The teddy is ___ the seesaw.", "on", "", "Gấu bông ở trên bập bênh."),
            List.of("swing", "phonics", "where", "Where’s the frisbee?", "It is under the swing.", "", "Nó ở dưới xích đu.")));
        var store = store();
        store.save(CurriculumExcel.merge(CurriculumExcel.read(workbook(data)), null).book());
        var adapter = new CurriculumDecks(store, new LessonDecks(new LessonImages(storage.toString())));
        var unit = new Selection("demo", "weather", List.of(), List.of());
        var preview = adapter.previewSentences(unit);
        assertEquals(12, preview.fill().size());
        assertEquals(12, preview.order().size());
        assertEquals(preview, adapter.previewSentences(unit));
        assertEquals(5, preview.fill().stream().filter(item -> !item.automatic()).count());
        var frames = preview.fill().stream().filter(SentenceBuilder.Item::explicit).toList();
        assertEquals(List.of("The ball is ___ the tree.", "The ball is ___ the net.", "The teddy is ___ the seesaw."),
            frames.stream().map(SentenceBuilder.Item::frame).toList());
        assertEquals(List.of("under", "in", "on"), frames.stream().map(SentenceBuilder.Item::word).toList());
        assertTrue(frames.stream().allMatch(item -> item.grammarOptions().size() == 2));
        assertTrue(preview.fill().stream().anyMatch(item -> item.automatic() && item.sentence().equals("The teddy is under the tree.")
            && item.meaning().equals("Gấu bông ở dưới cái cây.")));
        for (var kind : SentenceBuilder.Kind.values()) {
            var defaults = adapter.prepare(unit, GameDeck.Mode.SENTENCE_FRAME, 3, null, false, false, false,
                new SentenceBuilder.Settings(kind, List.of())).deck();
            assertEquals(10, defaults.questions().size());
            var questions = kind == SentenceBuilder.Kind.FILL ? preview.fill() : preview.order();
            var picked = adapter.prepare(unit, GameDeck.Mode.SENTENCE_FRAME, 3, null, false, false, false,
                new SentenceBuilder.Settings(kind, List.of(), questions.stream().map(SentenceBuilder.Item::id).toList())).deck();
            assertEquals(12, picked.questions().size());
        }
    }

    @Test
    void sentenceRegistrySubstitutesOnlyCompatibleWordsAndKeepsModesIndependent() {
        var grammar = List.of(
            sentenceRule("What’s this? / It’s a ...", "It’s a folder."),
            sentenceRule("my / your", "This is my book."),
            sentenceRule("I can ... / I can’t ...", "I can swim."),
            sentenceRule("I don’t like ...", "I don’t like apples."),
            sentenceRule("Present continuous", "She is swimming."),
            sentenceRule("He has ...", "He has a book."),
            sentenceRule("Can you run?", ""),
            sentenceRule("Who is she?", ""));
        var vocabulary = java.util.Map.of("folder", "bìa tài liệu", "book", "quyển sách", "pencil", "bút chì",
            "swim", "bơi", "run", "chạy", "jump", "nhảy", "running", "đang chạy",
            "apple", "táo", "milk", "sữa", "blue", "xanh dương").entrySet().stream()
            .sorted(java.util.Map.Entry.comparingByKey()).map(row -> new Row(java.util.Map.of("word", row.getKey(),
                "meaning", row.getValue()), List.of())).toList();
        var answer = new Row(java.util.Map.of("prompt", "I can ___.", "answer", "run", "meaning", "Con có thể chạy.",
            "accepted_answers", "I can run.|run"), List.of());
        var preview = SentenceBuilder.preview(List.of(answer), grammar, vocabulary, java.util.Set.of());
        var order = preview.order().stream().map(SentenceBuilder.Item::sentence).toList();
        var fill = preview.fill().stream().map(SentenceBuilder.Item::sentence).toList();
        for (String sentence : List.of("It is a pencil.", "This is your book.", "I can jump.", "I can\u0027t run.",
                "I don\u0027t like milk.", "She is running.", "He has a pencil.")) {
            assertTrue(order.contains(sentence), () -> sentence + " missing from " + order);
            assertTrue(fill.contains(sentence), () -> sentence + " missing from " + fill);
        }
        assertTrue(order.containsAll(List.of("Can you run?", "Who is she?")));
        assertTrue(fill.stream().noneMatch(text -> text.endsWith("?")));
        assertTrue(order.stream().noneMatch(text -> text.contains("can running") || text.contains("can blue") || text.contains("has a swim")));
        assertTrue(preview.fill().stream().anyMatch(item -> item.explicit() && item.word().equals("run") && item.frame().equals("I can ___.")));
        var fallback = SentenceBuilder.preview(List.of(), List.of(sentenceRule("I wear ...", "I wear a hat.")), List.of(), java.util.Set.of());
        assertEquals(1, fallback.order().size());
        assertTrue(fallback.fill().isEmpty());
    }

    private static Row sentenceRule(String pattern, String example) {
        return new Row(java.util.Map.of("grammar_code", pattern, "pattern", pattern, "example", example), List.of());
    }

    private CurriculumStore store() {
        var images = new LessonImages(storage.toString());
        return new CurriculumStore(storage.toString(), json, images, new LessonStore(storage.toString(), json, Clock.systemUTC()));
    }

    @Test
    void classificationUsesOnlySelectedRowsAndEachWordsOwnLessonTitles() throws Exception {
        var store = store();
        var data = fixture();
        data.put("Units", List.of(List.of("weather", "1", "Around us", "Chủ đề ghép", "STANDARD", "10")));
        data.put("Lessons", List.of(
            List.of("words", "weather", "1", "Fruits", "WORDS", "", "1"),
            List.of("words2", "weather", "2", "Colors", "WORDS", "", "2"),
            List.of("phonics", "weather", "3", "Sounds", "PHONICS", "", "3")));
        data.put("Vocabulary", List.of(
            List.of("fruit-orange", "words", "orange"), List.of("color-orange", "words2", "orange"),
            List.of("banana", "words", "banana")));
        store.save(CurriculumExcel.merge(CurriculumExcel.read(workbook(data)), null).book());
        var adapter = new CurriculumDecks(store, null);
        var selected = new Selection("demo", "weather", List.of("words", "words2"),
            List.of(new Ref("Vocabulary", "fruit-orange"), new Ref("Vocabulary", "color-orange")));
        var summary = adapter.classify(selected);
        assertEquals("Chủ đề ghép", summary.declaredTopic());
        assertEquals(VocabularyClassification.Topic.MIXED, summary.topic());
        assertEquals(Map.of("fruit-orange", VocabularyClassification.Category.FRUIT, "color-orange", VocabularyClassification.Category.COLOR),
            summary.entries().stream().collect(java.util.stream.Collectors.toMap(
                VocabularyClassification.Entry::vocabularyId, VocabularyClassification.Entry::category)));
    }

    @Test
    void wordRaceBuildsFromUnitWithoutGrammarOrPictures() throws Exception {
        var store = store();
        var data = fixture();
        data.remove("Grammar");
        data.remove("Sentences");
        data.put("Vocabulary", List.of(List.of("weather-item", "words", "umbrella"),
            List.of("sunny", "words", "sunny")));
        store.save(CurriculumExcel.merge(CurriculumExcel.read(workbook(data)), null).book());
        var adapter = new CurriculumDecks(store, new LessonDecks(new LessonImages(storage.toString())));
        var scope = new Selection("demo", "weather", List.of("words"), List.of());
        var deck = adapter.prepare(scope, GameDeck.Mode.WORD_RACE, 4, null, false, false).deck();
        assertEquals(Map.of(WordRace.Type.MISSING_LETTERS, 2), deck.racePool().counts());
        assertEquals(2, deck.racePool().order(10).size());
        var adventure = adapter.prepare(scope, GameDeck.Mode.WORD_RACE, 4, null, false, false, false, null,
            new WordRace.Settings(WordRace.Mode.MIXED, null, WordRace.Gameplay.ADVENTURE)).deck();
        assertEquals(new Ref("Vocabulary", "weather-item"), adventure.racePool().source().vocabulary().get("umbrella"));
    }

    @Test
    void defaultImagesAreOptInForPictureGamesAndNeverBecomeSourceImages() throws Exception {
        var images = new LessonImages(storage.toString());
        var store = store();
        var adapter = new CurriculumDecks(store, new LessonDecks(images));
        var data = fixture();
        data.put("Vocabulary", List.of(List.of("umbrella", "words", "umbrella"),
            List.of("sunny", "words", "sunny", "", "", "", "missing-art")));
        var preview = CurriculumExcel.merge(CurriculumExcel.read(workbook(data)), null);
        assertThrows(Invalid.class, () -> store.save(preview.book()));
        var cleared = new LinkedHashMap<>(data);
        cleared.put("Vocabulary", List.of(List.of("umbrella", "words", "umbrella"), List.of("sunny", "words", "sunny")));
        var saved = store.save(CurriculumExcel.merge(CurriculumExcel.read(workbook(cleared)), null).book());
        var selected = new Selection("demo", "weather", List.of("words"), List.of());
        var mode = GameDeck.Mode.LISTEN_PICTURE;
        var strict = assertThrows(Lesson.Invalid.class, () -> adapter.prepare(selected, mode, 2, null, false, false));
        assertTrue(strict.issues.stream().allMatch(issue -> issue.code().equals("REQUIRED_PICTURE")));
        var deck = adapter.prepare(selected, mode, 2, null, false, false, true).deck();
        assertTrue(deck.usesDefaultImages());
        var first = deck.questions().getFirst();
        assertEquals("umbrella", first.wordForChoice(first.answer()));
        assertTrue(first.pictures().values().stream().allMatch(image -> image.kind() == Lesson.PictureKind.PLACEHOLDER));
        assertEquals(2, first.pictures().values().stream().map(Lesson.Picture::value).distinct().count());
        assertTrue(deck.sourceCards().stream().allMatch(card -> card.picture() == null));
        assertEquals(saved, store.get("demo"));

        var real = store.upload("missing-art", "Nắng", "", picture());
        store.save(CurriculumExcel.merge(CurriculumExcel.read(workbook(data)), saved).book());
        var mixed = adapter.prepare(selected, mode, 2, null, false, false, true).deck();
        assertEquals(real.id().toString(), mixed.sourceCards().get(1).picture().value());
        assertEquals(Lesson.PictureKind.UPLOAD, mixed.questions().get(1).answerPicture().kind());
        assertThrows(Lesson.Invalid.class, () -> LessonDecks.normalize(
            new Lesson.Draft("Invalid saved picture", "", deck.cards())));
    }

    @Test
    void updatesOnlyImageHintsForExistingLinksAndKeepsThemAfterStoreReload() throws Exception {
        var store = store();
        store.upload("red-umbrella", "Umbrella", "", picture());
        var original = store.save(CurriculumExcel.merge(CurriculumExcel.read(legacyWorkbook()), null).book());
        var changed = fixture();
        changed.put("Vocabulary", List.of(
            List.of("umbrella", "words", "Other word", "Other meaning", "", "", "other-art", "", "2", "1", "3", "rain umbrella"),
            List.of("unknown", "words", "unknown", "", "", "", "", "", "9")));
        var imported = CurriculumExcel.read(workbook(changed));
        assertEquals("3", imported.book().rows("Vocabulary").getFirst().get("image_order"));
        var preview = CurriculumExcel.metadata(workbook(changed), original, "a".repeat(64));
        assertEquals(5, preview.changes().size());
        assertEquals(1, preview.skipped().size());
        assertEquals(original, store.get("demo"));
        var saved = store.save(preview.book());
        var row = store().get("demo").rows("Vocabulary").getFirst();
        assertEquals("umbrella", row.get("word"));
        assertEquals("Cái ô", row.get("meaning"));
        assertEquals("red-umbrella", row.get("image_key"));
        assertEquals("a".repeat(64), row.get(PDF_HASH));
        assertEquals("2", row.get("pdf_page"));
        assertEquals(List.of("words", "words2"), row.lessons());
        assertEquals(original.rows("Units"), saved.rows("Units"));
        assertEquals(original.rows("Lessons"), saved.rows("Lessons"));
        assertThrows(RoomError.class, () -> store.save(preview.book()));

        changed.put("Vocabulary", List.of(
            List.of("umbrella", "words", "umbrella", "", "", "", "", "", "2"),
            List.of("umbrella", "words2", "umbrella", "", "", "", "", "", "3")));
        var ambiguous = CurriculumExcel.metadata(workbook(changed), saved, null);
        assertEquals(2, ambiguous.skipped().size());
        assertTrue(ambiguous.changes().isEmpty());
    }

    @Test
    void importsCoordinateColumnsAndProtectsExistingRegionFromOlderMetadata() throws Exception {
        var data = fixture();
        String hash = "c".repeat(64);
        data.put("Curriculum", List.of(List.of("demo", "Demo", "", "", "", hash)));
        data.put("Vocabulary", List.of(List.of("umbrella", "words", "umbrella", "Cái ô", "", "", "red-umbrella", "",
            "2", "1", "1", "umbrella", ".1", ".2", ".3", ".4")));
        var store = store();
        store.upload("red-umbrella", "Umbrella", "", picture());
        var original = store.save(CurriculumExcel.merge(CurriculumExcel.read(workbook(data)), null).book());
        var row = original.rows("Vocabulary").getFirst();
        assertEquals(hash, row.get(PDF_HASH));
        assertEquals(.3, CurriculumPdf.Crop.from(row.fields()).width());
        assertThrows(Invalid.class, () -> CurriculumExcel.metadata(workbook(data), original, "d".repeat(64)));
        data.put("Curriculum", fixture().get("Curriculum"));
        data.put("Vocabulary", List.of(List.of("umbrella", "words", "other", "other meaning", "", "", "new-asset", "",
            "3", "2", "1", "new label", ".8")));
        var older = CurriculumExcel.metadata(workbook(data), original, null).book().rows("Vocabulary").getFirst();
        assertEquals("2", older.get("pdf_page"));
        assertEquals(".1", older.get("crop_x"));
        assertEquals(hash, older.get(PDF_HASH));
        assertEquals("new label", older.get("image_label"));
        data.put("Vocabulary", List.of(List.of("umbrella", "words", "other", "other meaning", "", "", "new-asset", "",
            "3", "2", "1", "new label", ".2", ".3", ".4", ".5")));
        var checked = CurriculumExcel.metadata(workbook(data), original, "d".repeat(64));
        assertEquals(original, store.get("demo"));
        store.save(checked.book());
        var reloaded = store().get("demo").rows("Vocabulary").getFirst();
        assertEquals("3", reloaded.get("pdf_page"));
        assertEquals(.5, CurriculumPdf.Crop.from(reloaded.fields()).height());
        assertEquals("d".repeat(64), reloaded.get(PDF_HASH));
        assertEquals("red-umbrella", reloaded.get("image_key"));
        assertEquals("Cái ô", reloaded.get("meaning"));
    }

    private static void validateTemplateFormatting(byte[] template) throws Exception {
        int sheets = 0;
        try (var zip = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(template))) {
            for (var entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
                String name = entry.getName();
                String xml = new String(zip.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
                if (name.startsWith("xl/worksheets/")) {
                    sheets++;
                    assertTrue(xml.contains("showGridLines=\u00270\u0027"));
                    assertTrue(xml.contains("topLeftCell=\u0027A2\u0027"));
                    assertTrue(xml.contains("r=\u00271\u0027 ht=\u002728\u0027"));
                    assertTrue(xml.contains("r=\u0027A51\u0027 s=\u00273\u0027/>"));
                    assertTrue(xml.contains("r=\u0027B51\u0027") && !xml.contains("<v>"));
                    if (name.equals("xl/worksheets/sheet4.xml")) {
                        assertTrue(xml.contains("width=\u002713\u0027 customWidth=\u00271\u0027 style=\u00274\u0027"));
                        assertTrue(xml.contains("r=\u0027P51\u0027 s=\u00274\u0027/>"));
                    }
                } else if (name.equals("xl/styles.xml")) {
                    assertTrue(xml.contains("FF6554C0") && xml.contains("FFF5F3FC") && xml.contains("0.000000"));
                }
            }
        }
        assertEquals(7, sheets);
    }

    private static MockMultipartFile legacyWorkbook() throws Exception {
        var bytes = new ByteArrayOutputStream();
        try (var in = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(CurriculumExcel.workbook(fixture())));
             var out = new java.util.zip.ZipOutputStream(bytes)) {
            for (var entry = in.getNextEntry(); entry != null; entry = in.getNextEntry()) {
                out.putNextEntry(new java.util.zip.ZipEntry(entry.getName()));
                byte[] content = in.readAllBytes();
                if (entry.getName().equals("xl/worksheets/sheet4.xml")) {
                    String xml = new String(content, java.nio.charset.StandardCharsets.UTF_8);
                    for (String field : PDF_FIELDS) {
                        xml = xml.replace("<c t='inlineStr'><is><t xml:space='preserve'>" + field + "</t></is></c>", "");
                    }
                    content = xml.getBytes(java.nio.charset.StandardCharsets.UTF_8);
                }
                out.write(content);
                out.closeEntry();
            }
        }
        return new MockMultipartFile("workbook", "legacy.xlsx", "application/octet-stream", bytes.toByteArray());
    }

    private static MockMultipartFile workbook(Map<String, List<List<String>>> rows) {
        return new MockMultipartFile("workbook", "lesson.xlsx", "application/octet-stream", CurriculumExcel.workbook(rows));
    }

    private static MockMultipartFile picture() throws Exception {
        var bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(12, 12, BufferedImage.TYPE_INT_ARGB), "png", bytes);
        return new MockMultipartFile("image", "red.png", "image/png", bytes.toByteArray());
    }

    private static Map<String, List<List<String>>> fixture() {
        return new LinkedHashMap<>(Map.of(
            "Curriculum", List.of(List.of("demo", "Demo tiếng Anh", "1", "Starter", "Mưa và nắng")),
            "Units", List.of(List.of("weather", "1", "Weather", "Mưa", "STANDARD", "10"),
                List.of("review", "2", "Review", "", "REVIEW", "20")),
            "Lessons", List.of(List.of("words", "weather", "1", "Words", "WORDS", "Đọc từ mới", "10"),
                List.of("phonics", "weather", "2", "Phonics", "PHONICS", "", "20"),
                List.of("words2", "review", "1", "Words", "WORDS", "", "10")),
            "Vocabulary", List.of(List.of("umbrella", "words", "umbrella", "Cái ô", "", "", "red-umbrella"),
                List.of("umbrella", "words2", "umbrella", "Cái ô", "", "", "red-umbrella")),
            "Grammar", List.of(List.of("it-is", "words", "It is", "It is …")),
            "Phonics", List.of(List.of("sun", "phonics", "s", "sun")),
            "Sentences", List.of(List.of("ask", "words", "it-is", "What is it?", "It's an umbrella.", "Umbrella|An umbrella"))));
    }
}
