package com.littleenglishquest;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Room-local rewards, updated under the RoomService lock. */
final class RoomRewards {
    /** COMPLETED: done with help. CHEER: a friend answered while this child watched. */
    enum Outcome { CORRECT, INCORRECT, COMPLETED, SKIPPED, CHEER }
    record View(int score, int gameStars, int sessionStars, int manualStars, int combo, int highestCombo,
                int correct, int evaluated) {}
    record Policy(int correctPoints, int correctStars, int fixedStars, int completionStars, int cheerStars,
                  int streakLength, int streakBonus, int finishStars, int gameLimit, int replayStars) {}
    static final Policy POLICY = new Policy(10, 2, 1, 1, 1, 3, 1, 3, 30, 3);
    private record RoundReward(int round, UUID pupil) {}
    private static final View EMPTY = new View(0, 0, 0, 0, 0, 0, 0, 0);
    private final Map<UUID, View> pupils = new HashMap<>();
    private final Map<RoundReward, View> settled = new HashMap<>();
    private final Set<UUID> manualRequests = new HashSet<>();
    private final Map<RoundReward, Integer> paid = new HashMap<>();
    private final Set<RoundReward> missed = new HashSet<>(); // Answered wrong before the question was reopened.
    private final Map<UUID, Set<Object>> played = new HashMap<>(); // Games each child already finished in this room.
    private Object game;

    View view(UUID pupil) { return pupils.getOrDefault(pupil, EMPTY); }

    void grade(int round, UUID pupil, Outcome outcome) {
        var before = view(pupil);
        var key = new RoundReward(round, pupil);
        if (settled.putIfAbsent(key, before) != null) return;
        boolean correct = outcome == Outcome.CORRECT;
        boolean fixed = correct && missed.contains(key);
        if (outcome == Outcome.INCORRECT) missed.add(key);
        int combo = switch (outcome) {
            case CORRECT -> fixed ? 0 : before.combo() + 1;
            case COMPLETED, CHEER -> before.combo();
            case INCORRECT, SKIPPED -> 0;
        };
        int stars = switch (outcome) {
            case CORRECT -> fixed ? POLICY.fixedStars()
                : POLICY.correctStars() + (combo % POLICY.streakLength() == 0 ? POLICY.streakBonus() : 0);
            case COMPLETED -> POLICY.completionStars();
            case CHEER -> POLICY.cheerStars();
            case INCORRECT, SKIPPED -> 0;
        };
        // Stars already given for this question stay with the child, so trying again only adds what is new.
        int given = paid.getOrDefault(key, 0);
        stars = replaying(pupil) ? 0 : Math.max(0, Math.min(stars - given, POLICY.gameLimit() - before.gameStars()));
        paid.put(key, given + stars);
        int assessed = outcome == Outcome.CORRECT || outcome == Outcome.INCORRECT ? 1 : 0;
        pupils.put(pupil, new View(before.score() + (correct ? POLICY.correctPoints() : 0),
            before.gameStars() + stars, before.sessionStars() + stars, before.manualStars(), combo,
            Math.max(combo, before.highestCombo()), before.correct() + (correct ? 1 : 0), before.evaluated() + assessed));
    }

    /** Everyone who stayed to the end gets the same thank-you, however many answers were right. */
    void finish(UUID pupil) {
        var before = view(pupil);
        int stars = Math.min(replaying(pupil) ? POLICY.replayStars() : POLICY.finishStars(), POLICY.gameLimit() - before.gameStars());
        pupils.put(pupil, new View(before.score(), before.gameStars() + stars, before.sessionStars() + stars, before.manualStars(),
            before.combo(), before.highestCombo(), before.correct(), before.evaluated()));
        if (game != null) played.computeIfAbsent(pupil, unused -> new HashSet<>()).add(game);
    }

    private boolean replaying(UUID pupil) { return game != null && played.getOrDefault(pupil, Set.of()).contains(game); }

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
        pupils.put(pupil, new View(before.score(), current.gameStars(), current.sessionStars(), current.manualStars(),
            before.combo(), before.highestCombo(), before.correct(), before.evaluated()));
    }

    boolean give(UUID pupil, UUID request) {
        if (!manualRequests.add(request)) return false;
        var before = view(pupil);
        pupils.put(pupil, new View(before.score(), before.gameStars(), before.sessionStars() + 1,
            before.manualStars() + 1, before.combo(), before.highestCombo(), before.correct(), before.evaluated()));
        return true;
    }

    void nextGame() { nextGame(null); }

    /** next identifies the game, so playing the same one again in this room is recognised. */
    void nextGame(Object next) {
        game = next;
        settled.clear();
        missed.clear();
        paid.clear();
        pupils.replaceAll((pupil, before) -> new View(0, 0, before.sessionStars(), before.manualStars(), 0, 0, 0, 0));
    }

    void clear() {
        settled.clear();
        missed.clear();
        paid.clear();
        played.clear();
        game = null;
        pupils.clear();
        manualRequests.clear();
    }
}
