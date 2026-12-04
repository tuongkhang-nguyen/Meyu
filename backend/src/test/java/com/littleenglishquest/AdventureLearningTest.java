package com.littleenglishquest;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

import static com.littleenglishquest.AdventureLearning.Assistance.INDEPENDENT;
import static com.littleenglishquest.AdventureLearning.Assistance.UNKNOWN;
import static com.littleenglishquest.AdventureLearning.Status.*;
import static com.littleenglishquest.WordRace.Type.*;
import static org.assertj.core.api.Assertions.assertThat;

class AdventureLearningTest {
    private static final Instant NOW = Instant.parse("2026-12-03T07:00:00Z");
    private static final AdventureLearning.Victory VICTORY =
        new AdventureLearning.Victory(AdventureLearning.Completion.ENDED_EARLY, 17, 3, .43, 2, 4);
    private final List<Lesson.Card> cards = List.of(card("doctor", "bác sĩ", "a1"), card("nurse", "y tá", "a2"),
        card("pilot", "phi công", "a3"), card("teacher", "giáo viên", "a4"), card("farmer", "nông dân", "a5"));
    private final WordRace.Pool pool = WordRace.build(cards, cards, 4,
        new WordRace.Settings(WordRace.Mode.MIXED, null, WordRace.Gameplay.ADVENTURE), List.of()).racePool();

    @Test
    void aggregatesTargetsOnceAndPreservesQuestionHistoryAndConflictingForms() {
        var listening = item("doctor", LISTEN_PICTURE);
        var picture = item("doctor", PICTURE_WORD);
        var spelling = item("doctor", MISSING_LETTERS);
        var nurse = item("nurse", PICTURE_WORD);
        var pilot = item("pilot", PICTURE_WORD);
        var teacher = item("teacher", PICTURE_WORD);
        var farmer = item("farmer", PICTURE_WORD);
        var run = run(List.of(listening, picture, spelling, nurse, pilot, teacher, farmer));
        var review = new AdventureReview(pool);
        review.recordOriginal(listening, 1, 1, AdventureReview.Result.INCORRECT, false);
        var alternate = review.allocate(3, 4, nurse, null);
        var history = new ArrayList<>(List.of(attempt(run, listening, false, UNKNOWN), attempt(run, picture, true, INDEPENDENT),
            attempt(run, spelling, false, UNKNOWN), attempt(run, nurse, true, INDEPENDENT),
            attempt(run, pilot, true, AdventureLearning.Assistance.ASSISTED),
            run.attempt(UUID.randomUUID(), teacher.id(), null, teacher.question(), null, true, false, UNKNOWN, 2, NOW),
            reviewAttempt(run, alternate, true, INDEPENDENT)));
        Set<UUID> presented = Set.of(listening.id(), picture.id(), spelling.id(), nurse.id(), pilot.id(), teacher.id());
        var summary = run.summarize(history, presented, review.scheduled(), VICTORY, 11, NOW);
        history.clear();
        assertThat(summary.questions().originals()).isEqualTo(new AdventureLearning.Counts(7, 5, 2, 2, 1, 1, 1, 2, 0));
        assertThat(summary.targets().total()).isEqualTo(5);
        assertThat(summary.targets().evaluated()).isEqualTo(3);
        var doctor = target(summary, "doctor");
        assertThat(doctor.status()).isEqualTo(CORRECT_AFTER_REVIEW);
        assertThat(doctor.requiresFurtherPractice()).isTrue();
        assertThat(doctor.originalAttempts()).hasSize(3);
        assertThat(doctor.reviewAttempts()).hasSize(1);
        assertThat(doctor.firstEvaluatedResult()).isEqualTo(AdventureLearning.Result.INCORRECT);
        assertThat(doctor.latestEvaluatedResult()).isEqualTo(AdventureLearning.Result.CORRECT);
        assertThat(doctor.questionTypes()).containsExactly(LISTEN_PICTURE, PICTURE_WORD, MISSING_LETTERS);
        assertThat(target(summary, "nurse").status()).isEqualTo(CORRECT_FIRST_ATTEMPT);
        assertThat(target(summary, "pilot").status()).isEqualTo(ASSISTED);
        assertThat(target(summary, "teacher").status()).isEqualTo(SKIPPED);
        assertThat(target(summary, "farmer").status()).isEqualTo(NOT_EVALUATED);
        assertThat(summary.accuracy().firstAttemptAccuracy()).isEqualTo(new AdventureLearning.Ratio(1, 3, 1d / 3));
        assertThat(summary.accuracy().finalIndependentCorrectCoverage()).isEqualTo(new AdventureLearning.Ratio(2, 5, .4));
        assertThat(summary.accuracy().learningCoverage()).isEqualTo(new AdventureLearning.Ratio(3, 5, .6));
        var pictureTypes = summary.questionTypes().stream().filter(type -> type.questionType() == PICTURE_WORD).findFirst().orElseThrow();
        assertThat(pictureTypes.originalAccuracy()).isEqualTo(new AdventureLearning.Ratio(3, 3, 1d));
        assertThat(pictureTypes.reviewAttempts()).isEqualTo(1);
        assertThat(pictureTypes.originalsEncountered()).isEqualTo(4);
        assertThat(pictureTypes.originals().assistedCompletions()).isEqualTo(1);
        assertThat(summary.gameplay()).isEqualTo(VICTORY);
        assertThat(summary.sessionStars()).isEqualTo(11);
        assertThat(summary.learningTargets()).isUnmodifiable();
        assertThat(doctor.originalAttempts()).isUnmodifiable();
    }

    @Test
    void keepsUnknownAssistanceAndZeroDenominatorsExplicit() {
        var picture = item("doctor", PICTURE_WORD);
        var run = run(List.of(picture));
        var pending = run.summarize(List.of(), Set.of(picture.id()), List.of(), VICTORY, 0, NOW);
        assertThat(pending.accuracy().firstAttemptAccuracy()).isEqualTo(new AdventureLearning.Ratio(0, 0, null));
        assertThat(pending.questionTypes().getFirst().originalAccuracy().value()).isNull();
        assertThat(pending.smartReview().successRate().value()).isNull();
        var summary = run.summarize(List.of(attempt(run, picture, true, UNKNOWN)), Set.of(picture.id()), List.of(), VICTORY, 0, NOW);
        assertThat(target(summary, "doctor").status()).isEqualTo(CORRECT_ASSISTANCE_UNKNOWN);
        assertThat(target(summary, "doctor").assistance()).isEqualTo(UNKNOWN);
        assertThat(summary.accuracy().firstAttemptAccuracy().value()).isNull();
        assertThat(summary.accuracy().finalIndependentCorrectCoverage()).isEqualTo(new AdventureLearning.Ratio(0, 1, null));
        assertThat(summary.accuracy().learningCoverage().value()).isEqualTo(1d);
        assertThat(summary.questions().originals().correctAssistanceUnknown()).isEqualTo(1);
        assertThat(summary.smartReview().targets()).isEmpty();
    }

    @Test
    void distinguishesWrongAssistedAndUnscheduledWhenReviewBudgetRunsOut() {
        var originals = List.of(item("doctor", PICTURE_WORD), item("nurse", PICTURE_WORD),
            item("pilot", PICTURE_WORD), item("teacher", PICTURE_WORD));
        var run = run(originals);
        var review = new AdventureReview(pool);
        var attempts = new ArrayList<AdventureLearning.Attempt>();
        for (var original : originals) {
            review.recordOriginal(original, 1, 1, AdventureReview.Result.INCORRECT, false);
            attempts.add(attempt(run, original, false, UNKNOWN));
        }
        var first = review.allocate(3, 6, null, null);
        var second = review.allocate(4, 6, null, null);
        var third = review.allocate(5, 6, null, null);
        assertThat(review.allocate(6, 6, null, null)).isNull();
        attempts.add(reviewAttempt(run, first, true, INDEPENDENT));
        attempts.add(reviewAttempt(run, second, false, UNKNOWN));
        var wrong = reviewAttempt(run, third, false, UNKNOWN);
        attempts.add(wrong);
        review.recordReview(third, AdventureReview.Result.INCORRECT, false);
        review.assist(third);
        var summary = run.summarize(attempts, Set.of(), review.scheduled(), VICTORY, 0, NOW);
        assertThat(summary.smartReview().targetsNeedingReview()).isEqualTo(4);
        assertThat(summary.smartReview().scheduled()).isEqualTo(3);
        assertThat(summary.smartReview().evaluated()).isEqualTo(3);
        assertThat(summary.smartReview().unsuccessful()).isEqualTo(1);
        assertThat(summary.smartReview().assisted()).isEqualTo(1);
        assertThat(summary.smartReview().withoutOpportunity()).isEqualTo(1);
        assertThat(summary.smartReview().successRate()).isEqualTo(new AdventureLearning.Ratio(1, 3, 1d / 3));
        assertThat(summary.smartReview().targets()).extracting(AdventureLearning.ReviewResult::reviewStatus).containsExactly(
            AdventureLearning.ReviewStatus.REVIEW_SUCCESS, AdventureLearning.ReviewStatus.REVIEW_UNSUCCESSFUL,
            AdventureLearning.ReviewStatus.REVIEW_ASSISTED, AdventureLearning.ReviewStatus.REVIEW_NOT_SCHEDULED);
        assertThat(wrong.result()).isEqualTo(AdventureLearning.Result.INCORRECT);
        assertThat(summary.targets().byStatus().get(NEEDS_MORE_PRACTICE)).isEqualTo(2);
    }

    @Test
    void distinguishesUnrevealedReviewFromExplicitSkipAndRedactsBothAnswerKeys() {
        var original = item("doctor", PICTURE_WORD);
        var run = run(List.of(original));
        var review = new AdventureReview(pool);
        review.recordOriginal(original, 1, 1, AdventureReview.Result.INCORRECT, false);
        var question = review.allocate(2, 2, null, null);
        var incorrect = attempt(run, original, false, UNKNOWN);
        var early = run.summarize(List.of(incorrect), Set.of(original.id()), review.scheduled(), VICTORY, 0, NOW);
        assertThat(early.questions().reviews().notEvaluated()).isEqualTo(1);
        assertThat(early.smartReview().targets().getFirst().reviewStatus()).isEqualTo(AdventureLearning.ReviewStatus.REVIEW_NOT_EVALUATED);
        assertThat(early.smartReview().withoutOpportunity()).isEqualTo(1);
        var skip = run.attempt(UUID.randomUUID(), original.id(), question, question.content(),
            question.content().answer(), false, false, UNKNOWN, 2, NOW);
        assertThat(skip.selectedAnswer()).isNull();
        assertThat(skip.correctAnswer()).isNull();
        var summary = run.summarize(List.of(incorrect, skip), Set.of(original.id()), review.scheduled(), VICTORY, 0, NOW);
        assertThat(summary.questions().reviews().skipped()).isEqualTo(1);
        assertThat(summary.smartReview().targets().getFirst().reviewStatus()).isEqualTo(AdventureLearning.ReviewStatus.REVIEW_SKIPPED);
        assertThat(summary.smartReview().successRate().value()).isNull();
    }

    @Test
    void usesCurriculumCodesAndUnitScopeForVocabularyGrammarAndSentences() {
        var grammar = new SentenceBuilder.Item(UUID.randomUUID(), "She is a doctor.", "Cô ấy là bác sĩ.", "She ___ a doctor.",
            "is", List.of("am", "are"), false, "be", true);
        var sentence = new SentenceBuilder.Item(UUID.randomUUID(), "I am a doctor.", "Tôi là bác sĩ.", "I ___ a doctor.",
            "am", List.of("is", "are"), false, "be", true);
        var deck = WordRace.build(cards, cards, 4, WordRace.DEFAULT, List.of(grammar, sentence));
        var questions = deck.racePool().items().stream().filter(item -> item.type() == SENTENCE_FRAME
            || item.type() == PICTURE_WORD && item.wordKey().equals("doctor")).toList();
        var references = Map.of(grammar.id(), new Curriculum.Ref("Grammar", "present-be"),
            sentence.id(), new Curriculum.Ref("Sentences", "sentence-3"));
        var vocabulary = Map.of("doctor", new Curriculum.Ref("Vocabulary", "occupation-1"));
        var first = new AdventureLearning(UUID.randomUUID(), UUID.randomUUID(), questions,
            new WordRace.Source("book", "unit-a", null, vocabulary, references), null, "Unit A", cards)
            .summarize(List.of(), Set.of(), List.of(), VICTORY, 0, NOW);
        var second = new AdventureLearning(UUID.randomUUID(), first.studentId(), questions,
            new WordRace.Source("book", "unit-b", null, vocabulary, references), null, "Unit B", cards)
            .summarize(List.of(), Set.of(), List.of(), VICTORY, 0, NOW);
        assertThat(first.learningTargets()).extracting(result -> result.target().id()).containsExactly(
            "curriculum:book:unit-a:VOCABULARY:occupation-1", "curriculum:book:unit-a:GRAMMAR:present-be",
            "curriculum:book:unit-a:SENTENCE:sentence-3");
        assertThat(second.learningTargets()).allMatch(result -> result.target().id().contains("unit-b"));
        assertThat(first.learningTargets().get(1).target().label()).isEqualTo("She ___ a doctor.");
        assertThat(target(first, "doctor").target().meaning()).isEqualTo("bác sĩ");
        assertThat(target(first, "doctor").target().image()).isEqualTo(cards.getFirst().picture());
    }

    private AdventureLearning run(List<WordRace.Item> deck) {
        return new AdventureLearning(UUID.randomUUID(), UUID.randomUUID(), deck, null, null, "Occupations", cards);
    }

    private WordRace.Item item(String word, WordRace.Type type) {
        return pool.items().stream().filter(item -> item.type() == type && item.wordKey().equals(word)).findFirst().orElseThrow();
    }

    private static AdventureLearning.TargetResult target(AdventureLearning.Summary summary, String name) {
        return summary.learningTargets().stream().filter(result -> result.target().label().equals(name)).findFirst().orElseThrow();
    }

    private static AdventureLearning.Attempt attempt(AdventureLearning run, WordRace.Item item, boolean correct,
                                                     AdventureLearning.Assistance assistance) {
        return run.attempt(UUID.randomUUID(), item.id(), null, item.question(), choice(item.question(), correct),
            true, correct, assistance, 1, NOW);
    }

    private static AdventureLearning.Attempt reviewAttempt(AdventureLearning run, AdventureReview.Question review, boolean correct,
                                                           AdventureLearning.Assistance assistance) {
        return run.attempt(UUID.randomUUID(), review.originalId(), review, review.content(), choice(review.content(), correct),
            true, correct, assistance, 3, NOW);
    }

    private static String choice(GameDeck.Question question, boolean correct) {
        return correct ? question.answer()
            : question.options().stream().filter(option -> !option.equals(question.answer())).findFirst().orElseThrow();
    }

    private static Lesson.Card card(String word, String meaning, String image) {
        return new Lesson.Card(word, meaning, new Lesson.Picture(Lesson.PictureKind.ANIMAL, image), word);
    }
}
