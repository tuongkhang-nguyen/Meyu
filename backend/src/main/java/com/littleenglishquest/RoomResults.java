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

// Lives with the room and is cleared at close or expiry. Only vocabulary cards may be copied to a lesson.
final class RoomResults {
    record Participant(String avatar, String name, Instant joinedAt) {}
    record Attempt(int roundNumber, int attemptNumber, int cardIndex, String choice, boolean correct) {}
    private record History(Participant participant, List<Attempt> attempts) {}

    private final Map<String, History> histories = new LinkedHashMap<>();

    Participant remember(String sessionId, String avatar, String name, Instant joinedAt) {
        History existing = histories.get(sessionId);
        var participant = new Participant(avatar, name, existing == null ? joinedAt : existing.participant().joinedAt());
        List<Attempt> attempts = existing == null ? new ArrayList<>() : existing.attempts();
        histories.put(sessionId, new History(participant, attempts));
        return participant;
    }

    void record(String sessionId, Attempt attempt) {
        histories.get(sessionId).attempts().add(attempt);
    }

    RoomView.Report summarize(List<Lesson.Card> cards, Set<Integer> difficultCards) {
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
            players.add(new RoomView.PlayerResult(player.avatar(), player.name(), player.joinedAt(), firstCorrect,
                mistakes.stream().map(index -> word(cards.get(index))).toList()));
        }
        var hardWords = difficultCards.stream()
            .sorted(Comparator.<Integer>comparingInt(index -> mistakesByCard.getOrDefault(index, 0)).reversed()
                .thenComparingInt(Integer::intValue))
            .map(index -> new RoomView.HardWord(word(cards.get(index)), mistakesByCard.getOrDefault(index, 0)))
            .toList();
        return new RoomView.Report(cards.size(), List.copyOf(players), hardWords);
    }

    void clear() {
        histories.clear();
    }

    private static RoomView.Word word(Lesson.Card card) {
        return new RoomView.Word(card.word(), card.meaning());
    }
}
