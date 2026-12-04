package com.littleenglishquest;

import static com.littleenglishquest.AdventureRace.Item.*;

import com.littleenglishquest.AdventureRace.Item;
import com.littleenglishquest.AdventureRace.ObjectOnRoad;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.UUID;

/** A fixed course per run. Rows are spaced for the fastest possible driving speed. */
final class AdventureCourse {
    private static final int FIRST_ROW = 225;
    private static final int ROW_GAP = 204;
    private static final int TRAIL_GAP = 82;
    private static final int REST_GAP = 335;
    // Former bubble and leaf rows remain open so the course keeps its recovery gaps.
    private static final Item[] OBSTACLES = { CONE, CRATE, ROCK, PUDDLE, BALL, null, TIRES, WORK_SIGN, null };

    private final List<ObjectOnRoad> road = new ArrayList<>();
    private final Random random;
    private final double limit;
    private double distance = FIRST_ROW;
    private int hazard;

    private AdventureCourse(UUID run, double finish) {
        random = new Random(run.getMostSignificantBits() ^ run.getLeastSignificantBits());
        limit = finish - 145;
    }

    static List<ObjectOnRoad> plan(UUID run, double finish) {
        var course = new AdventureCourse(run, finish);
        for (int i = 0; i < 5; i++) {
            Item prize = switch (i) { case 2 -> MINI_FUEL; case 3 -> null; default -> STAR; };
            course.single(course.random.nextInt(3), prize);
        }
        for (int ordinal = 0; course.distance < course.limit; ordinal++) {
            int lane = course.random.nextInt(3);
            switch (ordinal % 7) {
                case 0 -> course.alternate(lane);
                case 1 -> course.trail(lane, MINI_FUEL);
                case 2 -> course.slalom(lane);
                case 3 -> course.trail(lane, null);
                case 4 -> course.gate(lane);
                case 5 -> course.trail(lane, NITRO);
                case 6 -> course.distance += REST_GAP;
            }
        }
        return List.copyOf(course.road);
    }

    private void single(int lane, Item prize) {
        add(lane, nextObstacle());
        add((lane + 1 + random.nextInt(2)) % 3, prize);
        distance += ROW_GAP;
    }

    private void alternate(int lane) {
        single(lane, STAR);
        single(2 - lane == lane ? 0 : 2 - lane, STAR);
    }

    private void slalom(int lane) {
        single(lane == 2 ? 2 : 0, STAR);
        single(1, STAR);
        single(lane == 2 ? 0 : 2, STAR);
    }

    private void gate(int safeLane) {
        for (int lane = 0; lane < 3; lane++) if (lane != safeLane) add(lane, nextObstacle());
        add(safeLane, STAR);
        distance += ROW_GAP;
    }

    private void trail(int lane, Item prize) {
        add(lane, STAR);
        distance += TRAIL_GAP;
        add(lane, prize);
        distance += TRAIL_GAP;
        add(lane, STAR);
        distance += ROW_GAP + (prize == NITRO ? TRAIL_GAP : 0);
    }

    private Item nextObstacle() { return OBSTACLES[hazard++ % OBSTACLES.length]; }

    private void add(int lane, Item kind) {
        if (kind != null && distance < limit) road.add(new ObjectOnRoad(road.size() + 1, lane, distance, kind));
    }
}
