package com.littleenglishquest;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

import static com.littleenglishquest.AdventureReview.Result.*;
import static com.littleenglishquest.WordRace.Type.*;
import static org.assertj.core.api.Assertions.assertThat;

class AdventureReviewTest {
    @Test
    void deduplicatesByTargetAndGivesAValidAlternativeTwoStationsLater() {
        var pool = pool(WordRace.Mode.VOCABULARY, Set.of(), List.of());
        var review = new AdventureReview(pool);
        var original = item(pool, LISTEN_PICTURE, "rabbit");
        review.recordOriginal(original, 1, 1, INCORRECT, false);
        review.recordOriginal(original, 1, 1, INCORRECT, false);
        review.recordOriginal(item(pool, MEANING_WORD, "rabbit"), 1, 1, INCORRECT, false);
        assertThat(review.view(null, false).pending()).isEqualTo(1);
        assertThat(review.allocate(1, 3, null, null)).isNull();
        assertThat(review.allocate(2, 3, null, null)).isNull();
        var question = review.allocate(3, 3, null, null);
        assertThat(question.type()).isEqualTo(PICTURE_WORD);
        assertThat(question.id()).isNotEqualTo(original.id());
        assertThat(question.originalId()).isEqualTo(original.id());
        assertThat(question.content().answerWord()).isEqualTo("rabbit");
        assertThat(question.content().options()).doesNotHaveDuplicates().contains(question.content().answer());
        review.recordReview(question, CORRECT, false);
        review.recordReview(question, INCORRECT, false);
        assertThat(review.view(question, false).correctAfterReview()).isEqualTo(1);
        assertThat(review.view(question, false).pending()).isZero();
        assertThat(review.allocate(4, 4, null, null)).isNull();
    }

    @Test
    void respectsCustomTypesAndUsesADifferentBlankWhenSpellingIsTheOnlyType() {
        var pool = pool(WordRace.Mode.CUSTOM, Set.of(PICTURE_WORD), List.of());
        var original = item(pool, PICTURE_WORD, "rabbit");
        var review = new AdventureReview(pool);
        review.recordOriginal(original, 1, 1, INCORRECT, false);
        var question = review.allocate(2, 2, null, null);
        assertThat(question.type()).isEqualTo(PICTURE_WORD);
        assertThat(question.content().options()).containsExactlyInAnyOrderElementsOf(original.question().options());

        var spelling = pool(WordRace.Mode.CUSTOM, Set.of(MISSING_LETTERS), List.of());
        var word = item(spelling, MISSING_LETTERS, "rabbit");
        var spellingReview = new AdventureReview(spelling);
        spellingReview.recordOriginal(word, 1, 1, INCORRECT, false);
        var variant = spellingReview.allocate(2, 2, null, null);
        assertThat(variant.type()).isEqualTo(MISSING_LETTERS);
        assertThat(variant.content().clue()).isNotEqualTo(word.question().clue());
        assertThat(variant.content().options()).doesNotHaveDuplicates().contains(variant.content().answer());
    }

    @Test
    void findsAnotherRealSentenceForTheSameGrammarTarget() {
        var first = new SentenceBuilder.Item(UUID.randomUUID(), "She is a doctor.", "Cô ấy là bác sĩ.",
            "She ___ a doctor.", "is", List.of("am", "are"), false, "be", true);
        var second = new SentenceBuilder.Item(UUID.randomUUID(), "He is happy.", "Cậu ấy vui.",
            "He ___ happy.", "is", List.of("am", "are"), false, "be", true);
        var pool = pool(WordRace.Mode.CUSTOM, Set.of(SENTENCE_FRAME), List.of(first, second));
        var original = item(pool, SENTENCE_FRAME, "is");
        assertThat(original.sourceRef()).isEqualTo(first.id().toString());
        var review = new AdventureReview(pool);
        review.recordOriginal(original, 1, 1, INCORRECT, false);
        var question = review.allocate(2, 2, null, null);
        assertThat(question.type()).isEqualTo(SENTENCE_FRAME);
        assertThat(question.content().answerPrompt()).isEqualTo(second.sentence());
        assertThat(question.content().answerWord()).isEqualTo(first.word());
    }

    @Test
    void limitsRunAndStationBudgetsAndKeepsUnresolvedTargetsForTheSummary() {
        var pool = pool(WordRace.Mode.VOCABULARY, Set.of(), List.of());
        var review = new AdventureReview(pool);
        var rabbit = item(pool, PICTURE_WORD, "rabbit");
        for (String word : List.of("rabbit", "duck", "cow", "pig")) {
            review.recordOriginal(item(pool, PICTURE_WORD, word), 1, 1, INCORRECT, false);
        }
        assertThat(review.allocate(2, 6, rabbit, null)).isNull();
        var first = review.allocate(3, 6, rabbit, null);
        assertThat(first.originalId()).isNotEqualTo(rabbit.id());
        assertThat(review.allocate(3, 6, null, null)).isNull();
        review.recordReview(first, CORRECT, false);
        review.recordReview(review.allocate(4, 6, null, null), CORRECT, true);
        var third = review.allocate(5, 6, null, null);
        review.recordReview(third, INCORRECT, false);
        assertThat(review.allocate(6, 6, null, null)).isNull();
        var summary = review.view(null, true);
        assertThat(summary.reviewed()).isEqualTo(3);
        assertThat(summary.correctAfterReview()).isEqualTo(1);
        assertThat(summary.assisted()).isEqualTo(1);
        assertThat(summary.needsPractice()).isEqualTo(3);
        assertThat(summary.practice()).anyMatch(target -> target.reviewType() == null
            && target.status() == AdventureReview.Status.NEEDS_MORE_PRACTICE);
    }

    private static WordRace.Item item(WordRace.Pool pool, WordRace.Type type, String word) {
        return pool.items().stream().filter(item -> item.type() == type && item.wordKey().equals(word)).findFirst().orElseThrow();
    }

    private static WordRace.Pool pool(WordRace.Mode mode, Set<WordRace.Type> types, List<SentenceBuilder.Item> sentences) {
        var cards = List.of(card("rabbit", "thỏ", "a1"), card("duck", "vịt", "a2"),
            card("cow", "bò", "a3"), card("pig", "heo", "a4"));
        return WordRace.build(cards, cards, 4, new WordRace.Settings(mode, types, WordRace.Gameplay.ADVENTURE), sentences).racePool();
    }

    private static Lesson.Card card(String word, String meaning, String image) {
        return new Lesson.Card(word, meaning, new Lesson.Picture(Lesson.PictureKind.ANIMAL, image), word);
    }
}
