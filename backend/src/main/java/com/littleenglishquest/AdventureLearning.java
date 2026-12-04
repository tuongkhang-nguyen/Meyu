package com.littleenglishquest;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Immutable question metadata and aggregation for one Adventure run. Attempts live in RoomResults. */
final class AdventureLearning {
    enum Kind { VOCABULARY, SENTENCE, GRAMMAR }
    enum AttemptType { ORIGINAL, REVIEW }
    enum Result { CORRECT, INCORRECT, ASSISTED_COMPLETION, SKIPPED, NOT_EVALUATED }
    enum Assistance { INDEPENDENT, ASSISTED, UNKNOWN }
    enum Status {
        CORRECT_FIRST_ATTEMPT, CORRECT_AFTER_REVIEW, CORRECT_ON_LATER_ORIGINAL, CORRECT_ASSISTANCE_UNKNOWN,
        ASSISTED, NEEDS_MORE_PRACTICE, SKIPPED, NOT_EVALUATED
    }
    enum ReviewStatus {
        REVIEW_SUCCESS, REVIEW_UNSUCCESSFUL, REVIEW_ASSISTED, REVIEW_CORRECT_ASSISTANCE_UNKNOWN,
        REVIEW_SKIPPED, REVIEW_NOT_SCHEDULED, REVIEW_NOT_EVALUATED
    }
    enum Completion { COMPLETED, ENDED_EARLY, CANCELLED, ROOM_CLOSED }

    record Context(String curriculum, String unit, List<String> lessons, List<Curriculum.Ref> items, UUID lessonId, String title) {}
    record Target(String id, Kind type, String label, String meaning, Lesson.Picture image, Curriculum.Ref source) {}
    record Answer(String id, String label) {}
    record Attempt(UUID runId, UUID studentId, UUID attemptId, UUID questionId, String learningTargetId,
                   WordRace.Type questionType, UUID originalQuestionId, AttemptType attemptType, int stationIndex,
                   Answer selectedAnswer, Answer correctAnswer, Result result, Assistance assistance, Instant finalizedAt) {
        boolean evaluated() { return AdventureLearning.evaluated(result); }
        boolean independentCorrect() { return result == Result.CORRECT && assistance == Assistance.INDEPENDENT; }
        boolean uncertainCorrect() { return result == Result.CORRECT && assistance == Assistance.UNKNOWN; }
    }
    record Ratio(int numerator, int denominator, Double value) {
        static Ratio of(int numerator, int denominator) { return known(numerator, denominator, true); }
        static Ratio known(int numerator, int denominator, boolean known) {
            return new Ratio(numerator, denominator, known && denominator > 0 ? (double) numerator / denominator : null);
        }
    }
    record Counts(int total, int evaluated, int correct, int incorrect, int assistedCompletions, int skipped,
                  int notEvaluated, int independentCorrect, int correctAssistanceUnknown) {
        Ratio answerAccuracy() { return Ratio.of(correct + assistedCompletions, evaluated); }
    }
    record Questions(Counts originals, Counts reviews) {}
    record Targets(int total, int evaluated, Map<Status, Integer> byStatus, int requiresFurtherPractice) {}
    record TargetResult(Target target, Result firstEvaluatedResult, Result latestEvaluatedResult, List<Attempt> originalAttempts,
                        List<Attempt> reviewAttempts, List<WordRace.Type> questionTypes, Assistance assistance,
                        Status status, boolean requiresFurtherPractice) {}
    record TypeResult(WordRace.Type questionType, int originalsEncountered, Counts originals, Ratio originalAccuracy,
                      Counts reviews, int reviewAttempts) {}
    record ReviewResult(String learningTargetId, UUID originalQuestionId, WordRace.Type originalQuestionType, Result originalResult,
                        UUID reviewQuestionId, WordRace.Type reviewQuestionType, Result reviewResult, Assistance assistance,
                        ReviewStatus reviewStatus, Status finalStatus) {}
    record Reviews(int targetsNeedingReview, int scheduled, int evaluated, int independentSuccess, int unsuccessful,
                   int assisted, int correctAssistanceUnknown, int skipped, int notScheduled, int notEvaluated,
                   int withoutOpportunity, Ratio successRate, List<ReviewResult> targets) {}
    record Accuracy(Ratio firstAttemptAccuracy, Ratio finalIndependentCorrectCoverage, Ratio learningCoverage) {}
    record Victory(Completion completion, int roadStars, int learningStarsEarned, double raceProgress,
                   int completedStations, int requiredStations) {}
    record Summary(UUID runId, WordRace.Gameplay mode, UUID studentId, Context context, Instant finalizedAt,
                   Victory gameplay, int sessionStars, Questions questions, Targets targets, Accuracy accuracy,
                   List<TargetResult> learningTargets, List<TypeResult> questionTypes, Reviews smartReview) {}

    private record Original(WordRace.Type type, Target target) {}
    private record Answered(Result result, Assistance assistance) {}

    private final UUID runId;
    private final UUID studentId;
    private final Context context;
    private final Map<UUID, Original> originals = new LinkedHashMap<>();
    private final Map<String, Target> targets = new LinkedHashMap<>();

    AdventureLearning(UUID runId, UUID studentId, List<WordRace.Item> deck, WordRace.Source source,
                      Curriculum.Selection selection, String title, List<Lesson.Card> sourceCards) {
        this.runId = runId;
        this.studentId = studentId;
        String curriculum = selection == null ? source == null ? null : source.curriculum() : selection.curriculum();
        String unit = selection == null ? source == null ? null : source.unit() : selection.unit();
        UUID lessonId = source == null ? null : source.lessonId();
        context = new Context(curriculum, unit, selection == null || selection.lessons() == null ? List.of() : List.copyOf(selection.lessons()),
            selection == null || selection.items() == null ? List.of() : List.copyOf(selection.items()), lessonId, title);
        String scope = curriculum != null ? "curriculum:" + curriculum + ":" + unit : lessonId != null ? "lesson:" + lessonId
            : "deck:" + UUID.nameUUIDFromBytes((title + "\n" + sourceCards).getBytes(StandardCharsets.UTF_8));
        for (var item : deck) {
            var target = target(scope, source, item);
            originals.put(item.id(), new Original(item.type(), targets.computeIfAbsent(target.id(), ignored -> target)));
        }
    }

    private static Target target(String scope, WordRace.Source source, WordRace.Item item) {
        boolean sentence = item.type() == WordRace.Type.SENTENCE_FRAME;
        var ref = source == null ? null : sentence ? source.sentences().get(UUID.fromString(item.sourceRef()))
            : source.vocabulary().get(item.wordKey());
        Kind kind = !sentence ? Kind.VOCABULARY : ref != null && ref.table().equals("Grammar") ? Kind.GRAMMAR : Kind.SENTENCE;
        String key = ref == null ? item.sourceRef() : ref.code();
        String label = sentence ? item.question().clue().split("\n", 2)[0] : item.card().word();
        var picture = item.card().picture();
        if (picture != null && picture.kind() == Lesson.PictureKind.PLACEHOLDER) picture = null;
        return new Target(scope + ":" + kind + ":" + key, kind, label, item.card().meaning(), picture, ref);
    }

    Attempt attempt(UUID attemptId, UUID originalId, AdventureReview.Question review, GameDeck.Question question,
                    String choice, boolean revealed, boolean passed, Assistance assistance, int station, Instant at) {
        var original = originals.get(originalId);
        Result result = !revealed || choice == null ? Result.SKIPPED : !passed ? Result.INCORRECT
            : assistance == Assistance.ASSISTED ? Result.ASSISTED_COMPLETION : Result.CORRECT;
        return new Attempt(runId, studentId, attemptId, review == null ? originalId : review.id(), original.target().id(),
            review == null ? original.type() : review.type(), originalId, review == null ? AttemptType.ORIGINAL : AttemptType.REVIEW,
            station, revealed ? answer(question, choice) : null, revealed ? answer(question, question.answer()) : null, result, assistance, at);
    }

    private static Answer answer(GameDeck.Question question, String choice) {
        if (choice == null) return null;
        String label = question.wordForChoice(choice);
        return new Answer(choice, label == null ? choice : label);
    }

    Summary summarize(List<Attempt> attempts, Set<UUID> opened, List<AdventureReview.Scheduled> scheduled,
                      Victory gameplay, int sessionStars, Instant at) {
        var byQuestion = new LinkedHashMap<UUID, List<Attempt>>();
        var byTarget = new LinkedHashMap<String, List<Attempt>>();
        for (var attempt : attempts) {
            byQuestion.computeIfAbsent(attempt.questionId(), ignored -> new ArrayList<>()).add(attempt);
            byTarget.computeIfAbsent(attempt.learningTargetId(), ignored -> new ArrayList<>()).add(attempt);
        }
        var schedulesByTarget = new HashMap<String, AdventureReview.Scheduled>();
        for (var schedule : scheduled) {
            var original = originals.get(schedule.question().originalId());
            schedulesByTarget.put(original.target().id(), schedule);
        }
        var targetResults = targets.values().stream().map(target -> targetResult(target, byTarget.getOrDefault(target.id(), List.of()),
            schedulesByTarget.get(target.id()))).toList();
        var reviewResults = reviewResults(targetResults, schedulesByTarget, byQuestion);
        var originalAnswers = originals.keySet().stream().map(id -> answerFor(byQuestion.getOrDefault(id, List.of()))).toList();
        var reviewAnswers = scheduled.stream().map(schedule -> answerFor(byQuestion.getOrDefault(schedule.question().id(), List.of()))).toList();
        var summary = new Questions(counts(originalAnswers), counts(reviewAnswers));
        return new Summary(runId, WordRace.Gameplay.ADVENTURE, studentId, context, at, gameplay, sessionStars, summary,
            targetCounts(targetResults), accuracy(targetResults), targetResults, typeResults(opened, scheduled, byQuestion), reviewResults);
    }

    private static TargetResult targetResult(Target target, List<Attempt> attempts, AdventureReview.Scheduled schedule) {
        var original = attempts.stream().filter(attempt -> attempt.attemptType() == AttemptType.ORIGINAL).toList();
        var review = attempts.stream().filter(attempt -> attempt.attemptType() == AttemptType.REVIEW).toList();
        var evaluated = attempts.stream().filter(Attempt::evaluated).toList();
        var first = evaluated.isEmpty() ? null : evaluated.getFirst();
        var latest = evaluated.isEmpty() ? null : evaluated.getLast();
        var missed = new HashMap<UUID, Attempt>();
        boolean independentlyReviewed = false;
        for (var attempt : evaluated) {
            if (attempt.result() == Result.INCORRECT) missed.put(attempt.questionId(), attempt);
            if (!attempt.independentCorrect()) continue;
            if (attempt.attemptType() == AttemptType.REVIEW) {
                independentlyReviewed |= missed.remove(attempt.originalQuestionId()) != null
                    || original.stream().anyMatch(prior -> prior.questionId().equals(attempt.originalQuestionId())
                        && prior.result() == Result.INCORRECT);
            } else {
                missed.values().removeIf(prior -> prior.attemptType() == AttemptType.ORIGINAL
                    && prior.questionType() == attempt.questionType());
            }
        }
        boolean assisted = schedule != null && schedule.assistedCompletion()
            || attempts.stream().anyMatch(attempt -> attempt.result() == Result.ASSISTED_COMPLETION);
        Status status;
        if (first != null && first.independentCorrect()) status = Status.CORRECT_FIRST_ATTEMPT;
        else if (independentlyReviewed) status = Status.CORRECT_AFTER_REVIEW;
        else if (original.stream().anyMatch(Attempt::independentCorrect)) status = Status.CORRECT_ON_LATER_ORIGINAL;
        else if (assisted) status = Status.ASSISTED;
        else if (!missed.isEmpty()) status = Status.NEEDS_MORE_PRACTICE;
        else if (evaluated.stream().anyMatch(Attempt::uncertainCorrect)) status = Status.CORRECT_ASSISTANCE_UNKNOWN;
        else status = attempts.isEmpty() ? Status.NOT_EVALUATED : Status.SKIPPED;
        Assistance assistance = assisted || attempts.stream().anyMatch(attempt -> attempt.assistance() == Assistance.ASSISTED)
            ? Assistance.ASSISTED : latest == null ? Assistance.UNKNOWN : latest.assistance();
        return new TargetResult(target, first == null ? Result.NOT_EVALUATED : first.result(),
            latest == null ? Result.NOT_EVALUATED : latest.result(), original, review,
            attempts.stream().map(Attempt::questionType).distinct().toList(), assistance, status, !missed.isEmpty());
    }

    private static Targets targetCounts(List<TargetResult> results) {
        var counts = new EnumMap<Status, Integer>(Status.class);
        for (var status : Status.values()) counts.put(status, 0);
        for (var target : results) counts.merge(target.status(), 1, Integer::sum);
        return new Targets(results.size(), results.size() - counts.get(Status.SKIPPED) - counts.get(Status.NOT_EVALUATED),
            Map.copyOf(counts), (int) results.stream().filter(TargetResult::requiresFurtherPractice).count());
    }

    private static Accuracy accuracy(List<TargetResult> results) {
        int firstCorrect = 0, firstKnown = 0, independent = 0, known = 0, assessed = 0;
        for (var target : results) {
            if (target.firstEvaluatedResult() == Result.NOT_EVALUATED) continue;
            assessed++;
            var first = target.originalAttempts().stream().filter(Attempt::evaluated).findFirst().orElseThrow();
            if (!first.uncertainCorrect()) firstKnown++;
            if (first.independentCorrect()) firstCorrect++;
            boolean confirmed = target.originalAttempts().stream().anyMatch(Attempt::independentCorrect)
                || target.reviewAttempts().stream().anyMatch(Attempt::independentCorrect);
            if (confirmed) independent++;
            if (confirmed || java.util.stream.Stream.concat(target.originalAttempts().stream(), target.reviewAttempts().stream())
                    .noneMatch(Attempt::uncertainCorrect)) known++;
        }
        return new Accuracy(Ratio.of(firstCorrect, firstKnown), Ratio.known(independent, results.size(), known > 0),
            Ratio.of(assessed, results.size()));
    }

    private List<TypeResult> typeResults(Set<UUID> opened, List<AdventureReview.Scheduled> scheduled, Map<UUID, List<Attempt>> byQuestion) {
        var result = new ArrayList<TypeResult>();
        for (var type : WordRace.Type.values()) {
            var presented = originals.entrySet().stream().filter(entry -> entry.getValue().type() == type && opened.contains(entry.getKey())).toList();
            var reviews = scheduled.stream().filter(entry -> entry.question().type() == type).toList();
            if (presented.isEmpty() && reviews.isEmpty()) continue;
            var originalCounts = counts(presented.stream().map(item -> answerFor(byQuestion.getOrDefault(item.getKey(), List.of()))).toList());
            var reviewAttempts = reviews.stream().map(item -> byQuestion.getOrDefault(item.question().id(), List.of())).toList();
            result.add(new TypeResult(type, presented.size(), originalCounts, originalCounts.answerAccuracy(),
                counts(reviewAttempts.stream().map(AdventureLearning::answerFor).toList()), reviewAttempts.stream().mapToInt(List::size).sum()));
        }
        return List.copyOf(result);
    }

    private static Reviews reviewResults(List<TargetResult> targets, Map<String, AdventureReview.Scheduled> scheduled,
                                         Map<UUID, List<Attempt>> byQuestion) {
        var results = new ArrayList<ReviewResult>();
        int reviewed = 0, success = 0, failed = 0, assisted = 0, unknown = 0, skipped = 0, unscheduled = 0, notEvaluated = 0;
        for (var target : targets) {
            var schedule = scheduled.get(target.target().id());
            var miss = target.originalAttempts().stream().filter(attempt -> attempt.result() == Result.INCORRECT
                && (schedule == null || attempt.questionId().equals(schedule.question().originalId()))).findFirst().orElse(null);
            if (miss == null) continue;
            var question = schedule == null ? null : schedule.question();
            var review = question == null ? new Answered(Result.NOT_EVALUATED, Assistance.UNKNOWN)
                : answerFor(byQuestion.getOrDefault(question.id(), List.of()));
            ReviewStatus status;
            if (question == null) { status = ReviewStatus.REVIEW_NOT_SCHEDULED; unscheduled++; }
            else if (schedule.assistedCompletion() || review.result() == Result.ASSISTED_COMPLETION) {
                status = ReviewStatus.REVIEW_ASSISTED; assisted++;
            } else if (review.result() == Result.CORRECT && review.assistance() == Assistance.INDEPENDENT) {
                status = ReviewStatus.REVIEW_SUCCESS; success++;
            } else if (review.result() == Result.CORRECT) {
                status = ReviewStatus.REVIEW_CORRECT_ASSISTANCE_UNKNOWN; unknown++;
            } else if (review.result() == Result.INCORRECT) { status = ReviewStatus.REVIEW_UNSUCCESSFUL; failed++; }
            else if (review.result() == Result.SKIPPED) { status = ReviewStatus.REVIEW_SKIPPED; skipped++; }
            else { status = ReviewStatus.REVIEW_NOT_EVALUATED; notEvaluated++; }
            if (evaluated(review.result())) reviewed++;
            var assistance = status == ReviewStatus.REVIEW_ASSISTED ? Assistance.ASSISTED : review.assistance();
            results.add(new ReviewResult(target.target().id(), miss.questionId(), miss.questionType(), miss.result(),
                question == null ? null : question.id(), question == null ? null : question.type(), review.result(), assistance, status, target.status()));
        }
        return new Reviews(results.size(), scheduled.size(), reviewed, success, failed, assisted, unknown, skipped, unscheduled,
            notEvaluated, unscheduled + notEvaluated,
            Ratio.known(success, reviewed, reviewed > unknown), List.copyOf(results));
    }

    private static Answered answerFor(List<Attempt> attempts) {
        for (int i = attempts.size() - 1; i >= 0; i--) {
            var attempt = attempts.get(i);
            if (attempt.evaluated()) return new Answered(attempt.result(), attempt.assistance());
        }
        return attempts.isEmpty() ? new Answered(Result.NOT_EVALUATED, Assistance.UNKNOWN)
            : new Answered(Result.SKIPPED, attempts.getLast().assistance());
    }

    private static Counts counts(List<Answered> answers) {
        int correct = 0, incorrect = 0, assisted = 0, skipped = 0, unseen = 0, independent = 0, unknown = 0;
        for (var answer : answers) {
            switch (answer.result()) {
                case CORRECT -> {
                    correct++;
                    if (answer.assistance() == Assistance.INDEPENDENT) independent++;
                    if (answer.assistance() == Assistance.UNKNOWN) unknown++;
                }
                case INCORRECT -> incorrect++;
                case ASSISTED_COMPLETION -> assisted++;
                case SKIPPED -> skipped++;
                case NOT_EVALUATED -> unseen++;
            }
        }
        return new Counts(answers.size(), correct + incorrect + assisted, correct, incorrect, assisted, skipped, unseen, independent, unknown);
    }

    private static boolean evaluated(Result result) {
        return result == Result.CORRECT || result == Result.INCORRECT || result == Result.ASSISTED_COMPLETION;
    }
}
