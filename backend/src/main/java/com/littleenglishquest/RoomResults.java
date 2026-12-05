package com.littleenglishquest;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

// Lives with the room and is cleared at close or expiry. Only vocabulary cards may be copied to a lesson.
final class RoomResults {
    record Participant(UUID id, String avatar, String name, Instant joinedAt) {}
    record Attempt(int roundNumber, int attemptNumber, int cardIndex, String choice, boolean correct,
                   RoomView.MissedQuestion missedQuestion, boolean assisted) {
        Attempt(int roundNumber, int attemptNumber, int cardIndex, String choice, boolean correct, RoomView.MissedQuestion missedQuestion) {
            this(roundNumber, attemptNumber, cardIndex, choice, correct, missedQuestion, false);
        }
    }
    private record RecordedAttempt(Attempt legacy, AdventureLearning.Attempt learning) {}
    private record History(Participant participant, List<RecordedAttempt> attempts, Set<Integer> participatedRounds) {
        List<Attempt> legacyAttempts() {
            return attempts.stream().map(RecordedAttempt::legacy).filter(java.util.Objects::nonNull).toList();
        }
    }

    private final Map<String, Integer> findAttempts = new HashMap<>();
    private final Map<String, Integer> findReveals = new HashMap<>();
    private final Map<String, History> histories = new LinkedHashMap<>();
    private final Set<UUID> learningAttempts = new HashSet<>();
    private final Set<RecordedAttempt> unpublished = new HashSet<>();

    Participant remember(String sessionId, String avatar, String name, Instant joinedAt) {
        History existing = histories.get(sessionId);
        var participant = new Participant(existing == null ? UUID.randomUUID() : existing.participant().id(),
            avatar, name, existing == null ? joinedAt : existing.participant().joinedAt());
        List<RecordedAttempt> attempts = existing == null ? new ArrayList<>() : existing.attempts();
        Set<Integer> rounds = existing == null ? new HashSet<>() : existing.participatedRounds();
        histories.put(sessionId, new History(participant, attempts, rounds));
        return participant;
    }

    void record(String sessionId, Attempt attempt) {
        addAttempt(sessionId, new RecordedAttempt(attempt, null));
    }

    void recordPending(String sessionId, Attempt attempt) {
        var pending = new RecordedAttempt(attempt, null);
        unpublished.add(pending);
        addAttempt(sessionId, pending);
    }

    private void addAttempt(String sessionId, RecordedAttempt attempt) {
        histories.get(sessionId).attempts().add(attempt);
        participate(sessionId, attempt.legacy().roundNumber());
    }

    void publishPending(int round, int attempt) {
        unpublished.removeIf(record -> record.legacy().roundNumber() == round && record.legacy().attemptNumber() == attempt);
    }

    void discardUnpublished() {
        for (var history : histories.values()) {
            history.attempts().removeIf(unpublished::contains);
            history.participatedRounds().retainAll(history.legacyAttempts().stream().map(Attempt::roundNumber).toList());
        }
        unpublished.clear();
    }

    boolean recordLearning(String player, AdventureLearning.Attempt learning, Attempt legacy) {
        if (!learningAttempts.add(learning.attemptId())) return false;
        histories.get(player).attempts().add(new RecordedAttempt(legacy, learning));
        if (legacy != null) participate(player, legacy.roundNumber());
        return true;
    }

    List<AdventureLearning.Attempt> learning(String player) {
        return histories.get(player).attempts().stream().map(RecordedAttempt::learning).filter(java.util.Objects::nonNull).toList();
    }

    void participate(String sessionId, int round) {
        histories.get(sessionId).participatedRounds().add(round);
    }

    void recordFindAttempt(String player, int round) {
        findAttempts.merge(player, 1, Integer::sum);
        participate(player, round);
    }

    void recordFindReveal(String player) {
        findReveals.merge(player, 1, Integer::sum);
    }

    private RoomView.FindSummary findSummary(String player, int total) {
        var attempts = histories.get(player).legacyAttempts();
        int found = (int) attempts.stream().filter(Attempt::correct).count();
        int incorrect = attempts.size() - found;
        int revealed = findReveals.getOrDefault(player, 0);
        return new RoomView.FindSummary(found, incorrect, revealed, total - found - incorrect - revealed, findAttempts.getOrDefault(player, 0));
    }

    RoomView.ChildResult forChild(String sessionId) {
        return forChild(sessionId, null);
    }

    RoomView.ChildResult forChild(String sessionId, Integer findTotal) {
        var latestAnswers = new LinkedHashMap<Integer, Attempt>();
        for (Attempt attempt : histories.get(sessionId).legacyAttempts()) {
            latestAnswers.put(attempt.roundNumber(), attempt);
        }
        var missed = latestAnswers.values().stream().filter(attempt -> !attempt.correct()).map(Attempt::missedQuestion).toList();
        return new RoomView.ChildResult(latestAnswers.size() - missed.size(), missed,
            findTotal == null ? null : findSummary(sessionId, findTotal));
    }

    RoomView.Report summarize(List<Lesson.Card> cards, Set<Integer> difficultCards, int totalRounds) {
        return summarize(cards, difficultCards, totalRounds, false, null);
    }

    RoomView.Report summarize(List<Lesson.Card> cards, Set<Integer> difficultCards, int totalRounds, boolean findObjects, RoomRewards rewards) {
        List<RoomView.PlayerResult> players = new ArrayList<>();
        Map<Integer, Integer> mistakesByCard = new HashMap<>();
        for (var entry : histories.entrySet()) {
            History history = entry.getValue();

            int firstCorrect = 0;
            Set<Integer> answered = new HashSet<>();
            Set<Integer> mistakes = new LinkedHashSet<>();
            for (Attempt attempt : history.legacyAttempts()) {
                if (answered.add(attempt.cardIndex()) && attempt.correct() && !attempt.assisted()) firstCorrect++;
                if (!attempt.correct()) mistakes.add(attempt.cardIndex());
            }
            mistakes.forEach(index -> mistakesByCard.merge(index, 1, Integer::sum));
            var player = history.participant();
            players.add(new RoomView.PlayerResult(player.id(), player.avatar(), player.name(), player.joinedAt(), firstCorrect,
                history.participatedRounds().size(), mistakes.stream().map(index -> word(cards.get(index))).toList(),
                findObjects ? findSummary(entry.getKey(), totalRounds) : null, rewards == null ? null : rewards.view(player.id())));
        }
        var hardWords = difficultCards.stream()
            .sorted(Comparator.<Integer>comparingInt(index -> mistakesByCard.getOrDefault(index, 0)).reversed()
                .thenComparingInt(Integer::intValue))
            .map(index -> new RoomView.HardWord(word(cards.get(index)), mistakesByCard.getOrDefault(index, 0)))
            .toList();
        return new RoomView.Report(cards.size(), totalRounds, List.copyOf(players), hardWords);
    }

    void clear() {
        histories.clear();
        findReveals.clear();
        findAttempts.clear();
        learningAttempts.clear();
        unpublished.clear();
    }

    void reset(Map<String, Participant> players) {
        clear();
        players.forEach((sessionId, player) -> histories.put(sessionId, new History(player, new ArrayList<>(), new HashSet<>())));
    }

    private static RoomView.Word word(Lesson.Card card) {
        return new RoomView.Word(card.word(), card.meaning());
    }
}
