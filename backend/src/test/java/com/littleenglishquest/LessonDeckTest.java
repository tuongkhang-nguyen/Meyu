package com.littleenglishquest;

import static com.littleenglishquest.GameDeck.Mode.*;
import static org.assertj.core.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockMultipartFile;
import tools.jackson.databind.json.JsonMapper;

class LessonDeckTest {
    @TempDir Path storage;

    @ParameterizedTest
    @ValueSource(ints = {31, 50, 100})
    void largePictureWordLessonsCanBeSavedReopenedEditedAndPlayed(int size) {
        var decks = new LessonDecks(new LessonImages(storage.toString()));
        var json = JsonMapper.builder().build();
        var lessons = new LessonStore(storage.toString(), json, Clock.systemUTC());
        var cards = IntStream.range(0, size)
            .mapToObj(index -> card("word " + index, "", Character.toString(0x1F300 + index), "")).toList();
        var original = decks.draft(new Lesson.Draft("Words", "", cards));
        var saved = lessons.create(original);
        var reopened = new LessonStore(storage.toString(), json, Clock.systemUTC());
        assertThat(reopened.get(saved.id()).draft()).isEqualTo(original);
        var adjusted = new ArrayList<>(original.cards());
        adjusted.set(size - 1, card("new final word", "", adjusted.getLast().picture().value(), ""));
        var edited = reopened.update(saved.id(), saved.revision(), decks.draft(new Lesson.Draft("Edited", "", adjusted)));
        var draft = lessons.get(edited.id()).draft();
        assertThat(draft.cards()).containsExactlyElementsOf(adjusted);
        var deck = decks.build(draft, PICTURE_WORD, 3);
        assertThat(deck.questions()).extracting(GameDeck.Question::answerWord).containsExactlyElementsOf(adjusted.stream().map(Lesson.Card::word).toList());
        assertThat(deck.questions()).allSatisfy(question -> assertThat(question.options()).hasSize(3));
    }

    @Test
    void lessonsSavedBeforeRevisionsCanBeOpenedAndUpdated() throws Exception {
        var id = UUID.randomUUID();
        Path directory = Files.createDirectory(storage.resolve("lessons"));
        Files.writeString(directory.resolve(id + ".json"), """
            {"id":"%s","draft":{"name":"Old lesson","note":"","cards":[]},"updatedAt":"2026-01-01T00:00:00Z"}
            """.formatted(id));
        var lessons = new LessonStore(storage.toString(), JsonMapper.builder().build(), Clock.systemUTC());
        assertThat(lessons.get(id).revision()).isZero();
        var updated = lessons.update(id, 0L, new Lesson.Draft("New title", "", List.of()));
        assertThat(updated.revision()).isEqualTo(1);
        assertThat(lessons.get(id).draft().name()).isEqualTo("New title");
    }

    @Test
    void missingLettersKeepSeparatorsAndAlwaysOfferTheNeededLetters() {
        for (var difficulty : MissingLetters.Difficulty.values()) {
            for (String word : List.of("I", "go", "apple", "ice-cream", "red  apple", "can't", "AAAA-AAAA", "A".repeat(100))) {
                var puzzle = MissingLetters.create(word, difficulty);
                var view = puzzle.view(null, false, false);
                assertThat(puzzle.blanks()).isNotEmpty();
                assertThat(puzzle.options()).doesNotHaveDuplicates();
                assertThat(String.join("", puzzle.cells())).isEqualTo(word.toUpperCase(java.util.Locale.ROOT));
                assertThat(puzzle.blanks().size()).isLessThanOrEqualTo(difficulty == MissingLetters.Difficulty.HARD ? 4
                    : difficulty == MissingLetters.Difficulty.NORMAL ? 2 : 1);
                assertThat(view.options()).hasSize(difficulty == MissingLetters.Difficulty.EASY ? 3
                    : difficulty == MissingLetters.Difficulty.NORMAL ? (puzzle.blanks().size() == 1 ? 4 : 6)
                    : puzzle.blanks().size() + 4);
                for (int index : puzzle.blanks()) {
                    assertThat(puzzle.cells().get(index)).matches("[A-Z]");
                    assertThat(view.options()).contains(puzzle.cells().get(index));
                    assertThat(view.cells().get(index)).isEqualTo("_");
                }
            }
        }
    }

    @Test
    void missingLettersValidateSelectedCardsAndKeepTheLessonUnchanged() {
        var decks = new LessonDecks(new LessonImages(storage.toString()));
        var original = decks.draft(new Lesson.Draft("Words", "", List.of(
            new Lesson.Card("apple", "", null, ""), new Lesson.Card("12 cats", "", null, ""))));
        var hard = new MissingLetters.Settings(MissingLetters.Difficulty.HARD, 1, false);
        var deck = decks.build(original, MISSING_LETTERS, 2, hard);
        assertThat(deck.questions()).hasSize(1);
        assertThat(deck.sourceCards()).isEqualTo(original.cards());
        assertThat(deck.questions().getFirst().cluePicture()).isNull();
        assertThat(original.cards()).hasSize(2);
        assertThatThrownBy(() -> decks.build(original, MISSING_LETTERS, 2, null))
            .isInstanceOfSatisfying(Lesson.Invalid.class, error ->
                assertThat(error.issues).extracting(Lesson.Issue::code).contains("REQUIRED_PICTURE", "LETTERS_INVALID_WORD"));
        assertThatThrownBy(() -> decks.build(original, MISSING_LETTERS, 2,
            new MissingLetters.Settings(MissingLetters.Difficulty.NORMAL, 3, true)))
            .isInstanceOfSatisfying(RoomError.class, error -> assertThat(error.code).isEqualTo("LETTERS_QUESTION_COUNT"));
    }

    @Test
    void orderedCardsProduceTwoChoicesAndSeparateReadingPromptFromAnswer() {
        var decks = new LessonDecks(new LessonImages(storage.toString()));
        var cards = List.of(
            card("rainy", "Có mưa", "🌧️", "It is rainy today."),
            card("sunny", "Có nắng", "☀️", ""),
            card("cloudy", "Nhiều mây", "☁️", ""));
        var draft = decks.draft(new Lesson.Draft("Weather", "", cards));
        var deck = decks.build(draft, LISTEN_PICTURE, 2);
        assertThat(deck.questions()).extracting(GameDeck.Question::answerWord).containsExactly("rainy", "sunny", "cloudy");
        assertThat(deck.questions().getFirst().prompt()).isEqualTo("It is rainy today.");
        assertThat(deck.questions()).allSatisfy(question -> {
            assertThat(question.options()).hasSize(2).contains(question.answer());
            assertThat(question.labels()).isNull();
            assertThat(question.pictures()).hasSize(2);
        });
        assertThat(decks.build(draft, PICTURE_WORD, 3).questions().getFirst().cluePicture().value()).isEqualTo("🌧️");
        assertThat(decks.build(draft, MEANING_WORD, 3).questions().getFirst().clue()).isEqualTo("Có mưa");
    }

    @Test
    void trueFalseBalancesMatchesAndReusesEachPictureOnReview() {
        var decks = new LessonDecks(new LessonImages(storage.toString()));
        var cards = List.of(card("red apple", "", "🍎", ""), card("banana", "", "🍌", ""));
        var deck = decks.build(decks.draft(new Lesson.Draft("Fruit", "", cards)), TRUE_FALSE, 3);
        assertThat(deck.questions()).extracting(GameDeck.Question::answer).containsExactlyInAnyOrder("true", "false");
        for (int index = 0; index < cards.size(); index++) {
            var question = deck.questions().get(index);
            var target = cards.get(index);
            assertThat(question.cluePicture()).isEqualTo(target.picture());
            assertThat(question.options()).containsExactly("true", "false");
            assertThat(question.answerWord()).isEqualTo(target.word());
            assertThat(question.clue()).isEqualTo(question.answer().equals("true") ? target.word() : cards.get(1 - index).word());
            assertThat(question.prompt()).contains(question.clue()).endsWith("?");
        }
        var three = List.of(cards.getFirst(), cards.getLast(), card("pear", "", "🍐", ""));
        assertThat(decks.build(decks.draft(new Lesson.Draft("Fruit", "", three)), TRUE_FALSE, 2).questions())
            .extracting(GameDeck.Question::answer).containsExactlyInAnyOrder("true", "true", "false");
    }

    @Test
    void trueFalseRequiresTwoCardsWithDistinctPictures() {
        var decks = new LessonDecks(new LessonImages(storage.toString()));
        var apple = card("red apple", "", "🍎", "");
        var small = decks.draft(new Lesson.Draft("Fruit", "", List.of(apple)));
        assertThatThrownBy(() -> decks.build(small, TRUE_FALSE, 2))
            .isInstanceOfSatisfying(Lesson.Invalid.class, error -> assertThat(error.issues).containsExactly(
                new Lesson.Issue(null, "cards", "NOT_ENOUGH_CARDS")));
        var draft = decks.draft(new Lesson.Draft("Fruit", "", List.of(apple,
            new Lesson.Card("banana", "", null, ""), card("pear", "", "🍎", ""))));
        assertThatThrownBy(() -> decks.build(draft, TRUE_FALSE, 2))
            .isInstanceOfSatisfying(Lesson.Invalid.class, error -> assertThat(error.issues).containsExactlyInAnyOrder(
                new Lesson.Issue(1, "picture", "REQUIRED_PICTURE"),
                new Lesson.Issue(0, "picture", "DUPLICATE_PICTURE"),
                new Lesson.Issue(2, "picture", "DUPLICATE_PICTURE")));
    }

    @Test
    void sentenceFrameKeepsTheBlankAndBuildsTheCompletedAnswer() {
        var decks = new LessonDecks(new LessonImages(storage.toString()));
        var cards = List.of(
            new Lesson.Card("red apple", "", null, "I see a ___."),
            new Lesson.Card("banana", "", null, "The ___ is yellow."),
            new Lesson.Card("pear", "", null, "I eat a ___ every day."));
        var draft = decks.draft(new Lesson.Draft("Fruit", "", cards));
        for (int count : List.of(2, 3)) {
            var deck = decks.build(draft, SENTENCE_FRAME, count);
            var question = deck.questions().getFirst();
            assertThat(question.clue()).isEqualTo("I see a ___.");
            assertThat(question.prompt()).isEqualTo("I see a red apple.");
            assertThat(question.answerPrompt()).isEqualTo(question.prompt());
            assertThat(question.options()).hasSize(count);
            assertThat(question.labels()).containsEntry(question.answer(), "red apple");
        }
    }

    @Test
    void sentenceFrameRejectsMissingRepeatedAndOverlongBlanks() {
        var decks = new LessonDecks(new LessonImages(storage.toString()));
        var draft = decks.draft(new Lesson.Draft("Fruit", "", List.of(
            new Lesson.Card("apple", "", null, "An apple."),
            new Lesson.Card("banana", "", null, "A ___ and a ___."),
            new Lesson.Card("pear", "", null, "A ____.")
        )));
        assertThatThrownBy(() -> decks.build(draft, SENTENCE_FRAME, 3))
            .isInstanceOfSatisfying(Lesson.Invalid.class, error -> assertThat(error.issues).containsExactly(
                new Lesson.Issue(0, "readPrompt", "SENTENCE_FRAME_BLANK"),
                new Lesson.Issue(1, "readPrompt", "SENTENCE_FRAME_BLANK"),
                new Lesson.Issue(2, "readPrompt", "SENTENCE_FRAME_BLANK")));
    }

    @Test
    void incompleteDraftIsAcceptedAndPreviewReportsTheRelevantCards() {
        var decks = new LessonDecks(new LessonImages(storage.toString()));
        var draft = decks.draft(new Lesson.Draft("Weather", "", List.of(
            new Lesson.Card("rainy", "", null, ""),
            card(" Rainy ", "Mưa", "🌧️", ""),
            card("cloudy", "mưa", "☁️", ""))));
        assertThatThrownBy(() -> decks.build(draft, LISTEN_PICTURE, 2))
            .isInstanceOfSatisfying(Lesson.Invalid.class, error -> assertThat(error.issues).contains(
                new Lesson.Issue(0, "picture", "REQUIRED_PICTURE"),
                new Lesson.Issue(0, "word", "DUPLICATE_WORD"),
                new Lesson.Issue(1, "word", "DUPLICATE_WORD")));
        assertThatThrownBy(() -> decks.build(draft, MEANING_WORD, 3))
            .isInstanceOfSatisfying(Lesson.Invalid.class, error -> assertThat(error.issues).contains(
                new Lesson.Issue(0, "meaning", "REQUIRED_MEANING"),
                new Lesson.Issue(1, "meaning", "DUPLICATE_MEANING")));
    }

    @Test
    void validatesImageBytesAndSizeIndependentlyOfTheFilename() {
        var images = new LessonImages(storage.toString());
        var fake = new MockMultipartFile("image", "weather.png", "image/png", new byte[] {0, 1, 2});
        assertThatThrownBy(() -> images.upload(fake)).isInstanceOf(RoomError.class).hasMessage("IMAGE_FORMAT");
        var large = new MockMultipartFile("image", "weather.png", "image/png", new byte[5 * 1024 * 1024 + 1]);
        assertThatThrownBy(() -> images.upload(large)).isInstanceOf(RoomError.class).hasMessage("IMAGE_SIZE");
    }

    private static Lesson.Card card(String word, String meaning, String emoji, String prompt) {
        return new Lesson.Card(word, meaning, new Lesson.Picture(Lesson.PictureKind.EMOJI, emoji), prompt);
    }
}
