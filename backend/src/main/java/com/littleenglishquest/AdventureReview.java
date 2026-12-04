package com.littleenglishquest;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.littleenglishquest.WordRace.Type.*;

final class AdventureReview {
    private static final int RUN_BUDGET = 3;
    private static final int PREFERRED_STATION_GAP = 2;

    enum Status { CORRECT_FIRST_ATTEMPT, NEEDS_REVIEW, CORRECT_AFTER_REVIEW, ASSISTED, NEEDS_MORE_PRACTICE, SKIPPED }
    enum Result { CORRECT, INCORRECT, SKIPPED }

    record Question(UUID id, String target, UUID originalId, WordRace.Type type, GameDeck.Question content) {}
    record Scheduled(Question question, boolean assistedCompletion) {}
    record Active(UUID originalId, WordRace.Type originalType) {}
    record Target(String content, WordRace.Type originalType, WordRace.Type reviewType, Result reviewResult, Status status) {}
    record View(Active active, int pending, int reviewed, long firstCorrect, long correctAfterReview,
                long assisted, int needsPractice, List<Target> practice) {}

    private static final class Learning {
        WordRace.Item original;
        int missedStation;
        int attempts;
        UUID lastQuestion;
        int lastAttempt;
        Result originalResult;
        boolean originalAssisted;
        Question review;
        Result reviewResult;
        boolean assistedCompletion;
        Status status;

        Learning(WordRace.Item original) {
            this.original = original;
        }

        boolean pending() { return missedStation > 0 && review == null; }

        boolean needsPractice() {
            return status == Status.NEEDS_REVIEW || status == Status.NEEDS_MORE_PRACTICE
                || status == Status.SKIPPED || status == Status.ASSISTED && missedStation > 0;
        }
    }

    private final WordRace.Pool pool;
    private final Map<String, Learning> targets = new LinkedHashMap<>();
    private int used;
    private int lastReviewStation;

    AdventureReview(WordRace.Pool pool) {
        this.pool = pool;
    }

    void recordOriginal(WordRace.Item item, int station, int attempt, Result result, boolean assisted) {
        var learning = targets.computeIfAbsent(target(item), key -> new Learning(item));
        if (!item.id().equals(learning.lastQuestion)) learning.lastAttempt = 0;
        if (attempt <= learning.lastAttempt) return;
        learning.attempts += attempt - learning.lastAttempt;
        learning.lastQuestion = item.id();
        learning.lastAttempt = attempt;
        learning.originalResult = result;
        learning.originalAssisted = assisted;
        switch (result) {
            case INCORRECT -> {
                if (learning.missedStation == 0) {
                    learning.original = item;
                    learning.missedStation = station;
                }
                learning.status = learning.review == null ? Status.NEEDS_REVIEW : Status.NEEDS_MORE_PRACTICE;
            }
            case CORRECT -> {
                if (learning.status == null || learning.status == Status.SKIPPED && learning.missedStation == 0) {
                    learning.status = assisted ? Status.ASSISTED : Status.CORRECT_FIRST_ATTEMPT;
                } else if (assisted && learning.pending()) {
                    learning.status = Status.ASSISTED;
                }
            }
            case SKIPPED -> {
                if (learning.status == null) learning.status = Status.SKIPPED;
            }
        }
    }

    Question allocate(int station, int stations, WordRace.Item before, WordRace.Item after) {
        if (used == RUN_BUDGET || lastReviewStation == station) return null;
        String previous = target(before);
        String next = target(after);
        var candidates = targets.entrySet().stream()
            .filter(entry -> entry.getValue().pending() && entry.getValue().missedStation < station)
            .sorted(Comparator.comparingInt(entry -> entry.getValue().missedStation)).toList();
        boolean useNearest = stations - station + 1 <= Math.min(candidates.size(), RUN_BUDGET - used);
        for (boolean adjacent : new boolean[]{false, true}) {
            for (var entry : candidates) {
                String key = entry.getKey();
                if ((key.equals(previous) || key.equals(next)) != adjacent) continue;
                var learning = entry.getValue();
                if (!useNearest && station - learning.missedStation < PREFERRED_STATION_GAP) continue;
                var review = createQuestion(key, learning.original);
                if (review == null) continue;
                learning.review = review;
                used++;
                lastReviewStation = station;
                return review;
            }
        }
        return null;
    }

    void recordReview(Question question, Result result, boolean assisted) {
        var learning = targets.get(question.target());
        if (learning.reviewResult != null) return;
        learning.reviewResult = result;
        if (result != Result.SKIPPED) learning.attempts++;
        learning.status = switch (result) {
            case CORRECT -> assisted ? Status.ASSISTED : Status.CORRECT_AFTER_REVIEW;
            case INCORRECT -> Status.NEEDS_MORE_PRACTICE;
            case SKIPPED -> Status.SKIPPED;
        };
    }

    void assist(Question question) {
        var learning = targets.get(question.target());
        if (learning.reviewResult == Result.INCORRECT) {
            learning.assistedCompletion = true;
            learning.status = Status.ASSISTED;
        }
    }

    List<Scheduled> scheduled() {
        return targets.values().stream().filter(learning -> learning.review != null)
            .map(learning -> new Scheduled(learning.review, learning.assistedCompletion)).toList();
    }

    View view(Question current, boolean finished) {
        if (targets.isEmpty()) return null;
        Active active = current == null ? null : new Active(current.originalId(), targets.get(current.target()).original.type());
        var practice = finished ? targets.values().stream().filter(Learning::needsPractice).map(learning -> {
            var original = learning.original;
            String content = original.type() == SENTENCE_FRAME ? original.card().readPrompt() : original.card().word();
            return new Target(content, original.type(), learning.review == null ? null : learning.review.type(), learning.reviewResult,
                learning.status == Status.NEEDS_REVIEW ? Status.NEEDS_MORE_PRACTICE : learning.status);
        }).toList() : List.<Target>of();
        int reviewed = (int) targets.values().stream().filter(learning -> learning.reviewResult != null
            && learning.reviewResult != Result.SKIPPED).count();
        int pending = (int) targets.values().stream().filter(Learning::needsPractice).count();
        return new View(active, pending, reviewed, count(Status.CORRECT_FIRST_ATTEMPT), count(Status.CORRECT_AFTER_REVIEW),
            count(Status.ASSISTED), practice.size(), practice);
    }

    private long count(Status status) {
        return targets.values().stream().filter(learning -> learning.status == status).count();
    }

    private Question createQuestion(String key, WordRace.Item original) {
        var enabled = pool.settings().enabled();
        var preference = switch (original.type()) {
            case LISTEN_PICTURE -> List.of(PICTURE_WORD);
            case PICTURE_WORD -> List.of(LISTEN_PICTURE);
            case MEANING_WORD -> List.of(PICTURE_WORD, LISTEN_PICTURE);
            case MISSING_LETTERS -> List.of(PICTURE_WORD, MISSING_LETTERS);
            case TRUE_FALSE -> List.of(PICTURE_WORD, MEANING_WORD);
            case SENTENCE_FRAME -> List.of(SENTENCE_FRAME);
        };
        for (var type : preference) {
            if (!enabled.contains(type)) continue;
            if (type == MISSING_LETTERS) {
                var variant = WordRace.spelling(original.card(), original.question().clue().indexOf('_'));
                if (!variant.clue().equals(original.question().clue()) && valid(type, variant))
                    return reviewQuestion(key, original, type, variant);
                continue;
            }
            for (var item : pool.items()) {
                if (item.type() == type && !item.id().equals(original.id()) && key.equals(target(item))
                    && (type != SENTENCE_FRAME || !item.card().readPrompt().equals(original.card().readPrompt()))
                    && valid(type, item.question()))
                    return reviewQuestion(key, original, type, item.question());
            }
        }
        return enabled.contains(original.type()) && valid(original.type(), original.question())
            ? reviewQuestion(key, original, original.type(), original.question()) : null;
    }

    private static Question reviewQuestion(String key, WordRace.Item original, WordRace.Type type, GameDeck.Question content) {
        return new Question(UUID.randomUUID(), key, original.id(), type, content.shuffleOptions());
    }

    private static boolean valid(WordRace.Type type, GameDeck.Question question) {
        var options = question.options();
        if (options.size() < 2 || !options.contains(question.answer()) || options.stream().distinct().count() != options.size()) return false;
        if (type == LISTEN_PICTURE) {
            var pictures = options.stream().map(question.pictures()::get).toList();
            return pictures.stream().allMatch(picture -> picture != null && picture.kind() != Lesson.PictureKind.PLACEHOLDER)
                && pictures.stream().map(picture -> List.of(picture.kind(), picture.value())).distinct().count() == options.size();
        }
        return question.labels() == null || options.stream()
            .map(option -> LessonDecks.key(question.labels().getOrDefault(option, option))).distinct().count() == options.size();
    }

    private static String target(WordRace.Item item) {
        if (item == null) return "";
        if (item.type() != SENTENCE_FRAME) return "vocabulary:" + item.sourceRef();
        if (item.topic().isBlank()) return "sentence:" + item.sourceRef();
        return "grammar:" + LessonDecks.key(item.topic()) + ":" + item.wordKey();
    }
}
