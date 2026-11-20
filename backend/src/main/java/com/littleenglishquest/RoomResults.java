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
                   RoomView.MissedQuestion missedQuestion) {}
    private record History(Participant participant, List<Attempt> attempts, Set<Integer> participatedRounds) {}

    private final Map<String, History> histories = new LinkedHashMap<>();

    Participant remember(String sessionId, String avatar, String name, Instant joinedAt) {
        History existing = histories.get(sessionId);
        var participant = new Participant(existing == null ? UUID.randomUUID() : existing.participant().id(),
            avatar, name, existing == null ? joinedAt : existing.participant().joinedAt());
        List<Attempt> attempts = existing == null ? new ArrayList<>() : existing.attempts();
        Set<Integer> rounds = existing == null ? new HashSet<>() : existing.participatedRounds();
        histories.put(sessionId, new History(participant, attempts, rounds));
        return participant;
    }

    void record(String sessionId, Attempt attempt) {
        histories.get(sessionId).attempts().add(attempt);
        participate(sessionId, attempt.roundNumber());
    }

    void participate(String sessionId, int round) {
        histories.get(sessionId).participatedRounds().add(round);
    }

    RoomView.ChildResult forChild(String sessionId) {
        var latestAnswers = new LinkedHashMap<Integer, Attempt>();
        for (Attempt attempt : histories.get(sessionId).attempts()) {
            latestAnswers.put(attempt.roundNumber(), attempt);
        }
        var missed = latestAnswers.values().stream().filter(attempt -> !attempt.correct()).map(Attempt::missedQuestion).toList();
        return new RoomView.ChildResult(latestAnswers.size() - missed.size(), missed);
    }

    RoomView.Report summarize(List<Lesson.Card> cards, Set<Integer> difficultCards, int totalRounds) {
        List<RoomView.PlayerResult> players = new ArrayList<>();
        Map<Integer, Integer> mistakesByCard = new HashMap<>();
        for (History history : histories.values()) {
            int firstCorrect = 0;
            Set<Integer> answered = new HashSet<>();
            Set<Integer> mistakes = new LinkedHashSet<>();
            for (Attempt attempt : history.attempts()) {
                if (answered.add(attempt.cardIndex()) && attempt.correct()) firstCorrect++;
                if (!attempt.correct()) mistakes.add(attempt.cardIndex());
            }
            mistakes.forEach(index -> mistakesByCard.merge(index, 1, Integer::sum));
            var player = history.participant();
            players.add(new RoomView.PlayerResult(player.id(), player.avatar(), player.name(), player.joinedAt(), firstCorrect,
                history.participatedRounds().size(), mistakes.stream().map(index -> word(cards.get(index))).toList()));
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
    }

    void reset(Map<String, Participant> players) {
        clear();
        players.forEach((sessionId, player) -> histories.put(sessionId, new History(player, new ArrayList<>(), new HashSet<>())));
    }

    private static RoomView.Word word(Lesson.Card card) {
        return new RoomView.Word(card.word(), card.meaning());
    }
}
