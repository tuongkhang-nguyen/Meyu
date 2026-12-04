package com.littleenglishquest;

import static com.littleenglishquest.Curriculum.*;
import static org.springframework.http.HttpStatus.BAD_REQUEST;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;

@Service
class CurriculumDecks {
    private final CurriculumStore curricula;
    private final LessonDecks decks;
    static final Map<GameDeck.Mode, List<String>> SOURCES = sources();

    CurriculumDecks(CurriculumStore curricula, LessonDecks decks) {
        this.curricula = curricula;
        this.decks = decks;
    }

    private static Map<GameDeck.Mode, List<String>> sources() {
        var modes = new EnumMap<GameDeck.Mode, List<String>>(GameDeck.Mode.class);
        for (var mode : GameDeck.Mode.values()) {
            if (mode != GameDeck.Mode.FARM) modes.put(mode, List.of("Vocabulary"));
        }
        modes.put(GameDeck.Mode.MISSING_LETTERS, List.of("Vocabulary", "Phonics"));
        modes.put(GameDeck.Mode.SENTENCE_FRAME, List.of("Vocabulary", "Sentences", "Grammar"));
        return Map.copyOf(modes);
    }

    RoomService.GameSetup prepare(Selection selection, GameDeck.Mode mode, int choiceCount, MissingLetters.Settings letters,
                                   boolean introduce, boolean review) {
        return prepare(selection, mode, choiceCount, letters, introduce, review, false);
    }

    RoomService.GameSetup prepare(Selection selection, GameDeck.Mode mode, int choiceCount, MissingLetters.Settings letters,
                                   boolean introduce, boolean review, boolean allowDefaultImages) {
        return prepare(selection, mode, choiceCount, letters, introduce, review, allowDefaultImages, null);
    }

    RoomService.GameSetup prepare(Selection selection, GameDeck.Mode mode, int choiceCount, MissingLetters.Settings letters,
                                   boolean introduce, boolean review, boolean allowDefaultImages, SentenceBuilder.Settings sentence) {
        return prepare(selection, mode, choiceCount, letters, introduce, review, allowDefaultImages, sentence, null);
    }

    RoomService.GameSetup prepare(Selection selection, GameDeck.Mode mode, int choiceCount, MissingLetters.Settings letters,
                                   boolean introduce, boolean review, boolean allowDefaultImages, SentenceBuilder.Settings sentence,
                                   WordRace.Settings race) {
        if (mode == GameDeck.Mode.SENTENCE_FRAME) {
            var scope = sentenceScope(selection);
            var kind = sentence == null ? SentenceBuilder.Kind.FILL : sentence.mode();
            var items = kind == SentenceBuilder.Kind.ORDER ? scope.preview().order() : scope.preview().fill();
            var omit = sentence == null || sentence.omit() == null ? List.<java.util.UUID>of() : sentence.omit();
            var defaults = kind == SentenceBuilder.Kind.ORDER ? scope.preview().defaultOrder() : scope.preview().defaultFill();
            var available = items.stream().map(SentenceBuilder.Item::id).collect(java.util.stream.Collectors.toSet());
            var include = sentence == null || sentence.include() == null ? defaults : sentence.include();
            if (include.size() > LessonDecks.MAX_CARDS || !available.containsAll(include) || choiceCount < 2 || choiceCount > 4)
                throw new RoomError(BAD_REQUEST, "INVALID_GAME_SETTINGS");
            var questions = items.stream().filter(item -> include.contains(item.id()) && !omit.contains(item.id()))
                .map(item -> SentenceBuilder.question(item, items, kind, choiceCount)).filter(java.util.Objects::nonNull).toList();
            if (questions.isEmpty()) throw new RoomError(BAD_REQUEST, "SENTENCE_NO_QUESTIONS");
            var ids = curricula.uploadedImageIds();
            var intro = scope.vocabulary().stream().limit(LessonDecks.MAX_CARDS).map(row -> new Lesson.Card(
                row.get("word"), row.get("meaning"), curricula.picture(row.get("image_key"), ids), row.get("read_prompt"))).toList();
            return new RoomService.GameSetup(GameDeck.sentences(questions, intro), scope.title(), introduce && !intro.isEmpty());
        }
        var content = select(selection, mode);
        var ids = curricula.uploadedImageIds();
        var cards = content.rows().stream().map(item -> {
            Row row = item.row();
            return new Lesson.Card(row.get("word"), row.get("meaning"), curricula.picture(row.get("image_key"), ids), row.get("read_prompt"));
        }).toList();
        var input = new Lesson.Draft(content.bookName(), "", cards);
        if (mode == GameDeck.Mode.WORD_RACE) {
            var draft = cards.isEmpty() ? input : LessonDecks.normalize(input);
            var settings = race == null ? WordRace.DEFAULT : race;
            var sentenceRefs = new HashMap<UUID, Ref>();
            boolean adventure = settings.gameplay() == WordRace.Gameplay.ADVENTURE;
            var scope = sentenceScope(selection, adventure ? sentenceRefs : null);
            var deck = decks.race(draft, choiceCount, settings, scope.preview().fill());
            if (adventure) {
                var vocabularyRefs = new HashMap<String, Ref>();
                content.rows().forEach(item -> vocabularyRefs.putIfAbsent(LessonDecks.key(item.row().get("word")), item.ref()));
                deck = deck.withRaceSource(new WordRace.Source(selection.curriculum(), selection.unit(), null, vocabularyRefs, sentenceRefs));
            }
            return new RoomService.GameSetup(deck, content.bookName() + " · " + content.context().getFirst(),
                introduce && !deck.introCards().isEmpty());
        }
        var draft = decks.draft(input);
        if (!allowDefaultImages && mode == GameDeck.Mode.MISSING_LETTERS && (letters == null || letters.difficulty() == null)
            && cards.stream().anyMatch(card -> card.picture() == null)) {
            letters = new MissingLetters.Settings(MissingLetters.Difficulty.NORMAL,
                letters == null ? null : letters.questionCount(), letters == null ? null : letters.showPicture());
        }
        var prepared = new VocabularyClassification.Preparation(content.input(), null);
        return new RoomService.GameSetup(decks.build(draft, mode, choiceCount, letters, allowDefaultImages, prepared), content.bookName() + " · " + content.context().getFirst(), introduce);
    }

    private record SentenceScope(String title, List<Row> vocabulary, SentenceBuilder.Preview preview) {}

    SentenceBuilder.Preview previewSentences(Selection selection) { return sentenceScope(selection).preview(); }

    private SentenceScope sentenceScope(Selection selection) {
        return sentenceScope(selection, null);
    }

    private SentenceScope sentenceScope(Selection selection, Map<UUID, Ref> references) {
        if (selection == null) throw invalid();
        var book = curricula.get(selection.curriculum());
        var unit = book.rows("Units").stream().filter(row -> row.get("unit_code").equals(selection.unit()))
            .findFirst().orElseThrow(CurriculumDecks::invalid);
        var lessons = scopedLessons(book, selection);
        var unitLessons = scopedLessons(book, new Selection(selection.curriculum(), selection.unit(), null, null));
        Set<Ref> selected = selection.items() == null ? Set.of() : new HashSet<>(selection.items());
        var available = new HashSet<Ref>();
        for (Sheet sheet : SCHEMA) {
            if (!SOURCES.get(GameDeck.Mode.SENTENCE_FRAME).contains(sheet.name())) continue;
            scopedRows(book, sheet.name(), unitLessons).forEach(row -> available.add(new Ref(sheet.name(), row.get(sheet.key()))));
        }
        if (!available.containsAll(selected)) throw invalid();
        var vocabulary = scopedRows(book, "Vocabulary", lessons);
        var sentences = scopedRows(book, "Sentences", unitLessons);
        var grammar = scopedRows(book, "Grammar", unitLessons);
        if (!lessons.equals(unitLessons)) {
            var directSentences = scopedRows(book, "Sentences", lessons);
            var grammarCodes = new HashSet<String>();
            scopedRows(book, "Grammar", lessons).forEach(row -> grammarCodes.add(row.get("grammar_code")));
            directSentences.stream().map(row -> row.get("grammar_code")).filter(code -> !code.isBlank()).forEach(grammarCodes::add);
            if (!directSentences.isEmpty() || !grammarCodes.isEmpty()) {
                sentences = directSentences.isEmpty()
                    ? sentences.stream().filter(row -> grammarCodes.contains(row.get("grammar_code"))).toList()
                    : directSentences;
                grammar = grammar.stream().filter(row -> grammarCodes.contains(row.get("grammar_code"))).toList();
            }
        }
        return new SentenceScope(book.info().get("title") + " · " + unit.get("title"), vocabulary,
            SentenceBuilder.preview(sentences, grammar, vocabulary, selected, references));
    }

    private static List<Row> scopedRows(Book book, String table, Set<String> lessons) {
        return book.rows(table).stream().filter(row -> row.lessons().stream().anyMatch(lessons::contains)).toList();
    }

    private static Set<String> scopedLessons(Book book, Selection selection) {
        var unitLessons = new HashSet<String>();
        for (Row row : book.rows("Lessons")) {
            if (row.get("unit_code").equals(selection.unit())) unitLessons.add(row.get("lesson_code"));
        }
        var lessonCodes = selection.lessons() == null || selection.lessons().isEmpty() ? unitLessons : new HashSet<>(selection.lessons());
        if (!unitLessons.containsAll(lessonCodes)) throw invalid();
        return lessonCodes;
    }

    VocabularyClassification.Summary classify(Selection selection) {
        return VocabularyClassification.classify(select(selection, GameDeck.Mode.FIND_OBJECTS).input());
    }

    private record SelectedRow(Ref ref, Row row) {}
    private record Content(String bookName, List<SelectedRow> rows, List<String> context,
                           Map<String, String> lessonTitles, String declaredTopic) {
        VocabularyClassification.Input input() {
            var terms = rows.stream().map(item -> new VocabularyClassification.Term(item.ref().code(),
                item.row().get("word"), item.row().get("meaning"), item.row().lessons().stream()
                    .filter(lessonTitles::containsKey).map(lessonTitles::get).toList())).toList();
            return new VocabularyClassification.Input(terms, context, declaredTopic);
        }
    }

    private Content select(Selection selection, GameDeck.Mode mode) {
        if (selection == null || mode == null || !SOURCES.containsKey(mode)) throw invalid();
        Book book = curricula.get(selection.curriculum());
        Row unit = book.rows("Units").stream().filter(row -> row.get("unit_code").equals(selection.unit()))
            .findFirst().orElseThrow(CurriculumDecks::invalid);
        var lessonCodes = scopedLessons(book, selection);
        Set<Ref> selected = selection.items() == null ? Set.of() : new HashSet<>(selection.items());
        var found = new HashSet<Ref>();
        var rows = new ArrayList<SelectedRow>();
        boolean useVocabularyByDefault = selected.isEmpty() && book.rows("Vocabulary").stream()
            .anyMatch(row -> row.lessons().stream().anyMatch(lessonCodes::contains));
        for (Sheet sheet : SCHEMA) {
            if (!SOURCES.get(mode).contains(sheet.name())) continue;
            if (useVocabularyByDefault && sheet.name().equals("Phonics")) continue;
            for (Row row : book.rows(sheet.name())) {
                var ref = new Ref(sheet.name(), row.get(sheet.key()));
                boolean linked = row.lessons().stream().anyMatch(lessonCodes::contains);
                if (!linked || (!selected.isEmpty() && !selected.contains(ref))) continue;
                found.add(ref);
                rows.add(new SelectedRow(ref, row));
                if (rows.size() > LessonDecks.MAX_CARDS) throw new RoomError(BAD_REQUEST, "LESSON_SIZE");
            }
        }
        if (!found.containsAll(selected)) throw invalid();
        var lessonTitles = new HashMap<String, String>();
        book.rows("Lessons").stream().filter(row -> lessonCodes.contains(row.get("lesson_code")))
            .forEach(row -> lessonTitles.put(row.get("lesson_code"), row.get("title")));
        String declared = unit.get("topic");
        return new Content(book.info().get("title"), List.copyOf(rows),
            List.of(unit.get("title"), declared, unit.get("description")), lessonTitles, declared.isBlank() ? null : declared);
    }

    private static RoomError invalid() {
        return new RoomError(BAD_REQUEST, "CURRICULUM_SELECTION");
    }
}
