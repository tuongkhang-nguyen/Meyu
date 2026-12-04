package com.littleenglishquest;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Room-local rewards, updated under the RoomService lock. */
final class RoomRewards {
    enum Outcome { CORRECT, INCORRECT, COMPLETED, SKIPPED }
    record View(int score, int gameStars, int sessionStars, int manualStars, int combo, int highestCombo,
                int correct, int evaluated) {}
    record Policy(int correctPoints, int correctStars, int effortStars, int completionStars, Map<Integer, Integer> comboBonus) {}
    static final Policy POLICY = new Policy(10, 2, 1, 1, Map.of(3, 1, 5, 2, 10, 3));
    private record RoundReward(int round, UUID pupil) {}
    private static final View EMPTY = new View(0, 0, 0, 0, 0, 0, 0, 0);
    private final Map<UUID, View> pupils = new HashMap<>();
    private final Map<RoundReward, View> settled = new HashMap<>();
    private final Set<UUID> manualRequests = new HashSet<>();

    View view(UUID pupil) { return pupils.getOrDefault(pupil, EMPTY); }

    void grade(int round, UUID pupil, Outcome outcome) {
        var before = view(pupil);
        if (settled.putIfAbsent(new RoundReward(round, pupil), before) != null) return;
        boolean correct = outcome == Outcome.CORRECT;
        int combo = switch (outcome) {
            case CORRECT -> before.combo() + 1;
            case COMPLETED -> before.combo();
            case INCORRECT, SKIPPED -> 0;
        };
        int stars = switch (outcome) {
            case CORRECT -> POLICY.correctStars() + POLICY.comboBonus().getOrDefault(combo, 0);
            case INCORRECT -> POLICY.effortStars();
            case COMPLETED -> POLICY.completionStars();
            case SKIPPED -> 0;
        };
        int assessed = outcome == Outcome.CORRECT || outcome == Outcome.INCORRECT ? 1 : 0;
        pupils.put(pupil, new View(before.score() + (correct ? POLICY.correctPoints() : 0),
            before.gameStars() + stars, before.sessionStars() + stars, before.manualStars(), combo,
            Math.max(combo, before.highestCombo()), before.correct() + (correct ? 1 : 0), before.evaluated() + assessed));
    }

    // Only the current round can be reopened. Manual awards are independent of its grade.
    void reopen(int round) {
        for (var key : settled.keySet().stream().filter(key -> key.round() == round).toList()) {
            reopen(round, key.pupil());
        }
    }

    void reopen(int round, UUID pupil) {
        var before = settled.remove(new RoundReward(round, pupil));
        if (before == null) return;
        var current = view(pupil);
        int sessionStars = current.sessionStars() - (current.gameStars() - before.gameStars());
        pupils.put(pupil, new View(before.score(), before.gameStars(), sessionStars, current.manualStars(),
            before.combo(), before.highestCombo(), before.correct(), before.evaluated()));
    }

    boolean give(UUID pupil, UUID request) {
        if (!manualRequests.add(request)) return false;
        var before = view(pupil);
        pupils.put(pupil, new View(before.score(), before.gameStars(), before.sessionStars() + 1,
            before.manualStars() + 1, before.combo(), before.highestCombo(), before.correct(), before.evaluated()));
        return true;
    }

    void nextGame() {
        settled.clear();
        pupils.replaceAll((pupil, before) -> new View(0, 0, before.sessionStars(), before.manualStars(), 0, 0, 0, 0));
    }

    void clear() {
        settled.clear();
        pupils.clear();
        manualRequests.clear();
    }
}
