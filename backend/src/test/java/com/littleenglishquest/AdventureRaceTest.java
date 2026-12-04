package com.littleenglishquest;

import static com.littleenglishquest.AdventureRace.Phase.*;
import static org.assertj.core.api.Assertions.*;

import java.util.stream.Collectors;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AdventureRaceTest {
    @Test
    void rapidSteeringDoesNotChangeForwardSpeedDistanceOrFuelUse() {
        UUID run = new UUID(4, 25);
        var straight = new AdventureRace(run, 2);
        var turning = new AdventureRace(run, 2);
        straight.start(0);
        turning.start(0);
        for (long time = 50; time <= 2400; time += 50) {
            straight.stepTo(time, true);
            turning.stepTo(time, true);
        }
        double entry = straight.telemetry().entry().distance();
        assertThat(entry).isEqualTo(1680);
        for (long time = 2450; time <= 3850; time += 50) {
            assertThat(turning.steer(0)).isTrue();
            assertThat(turning.steer(2)).isTrue();
            straight.stepTo(time, true);
            turning.stepTo(time, true);
            var forward = straight.telemetry();
            var steering = turning.telemetry();
            assertThat(steering.lane()).isEqualTo(2);
            assertThat(steering.speed()).isEqualTo(forward.speed());
            assertThat(steering.distance()).isEqualTo(forward.distance());
            assertThat(steering.fuel()).isEqualTo(forward.fuel());
        }
        var end = turning.telemetry();
        assertThat(100 - end.fuel()).isCloseTo(end.distance() * .0616, within(.00001));
    }

    @Test
    void plannedPatternsKeepAnEscapeLaneAndRecoveryTimeBetweenObstacleRows() {
        for (int seed = 0; seed < 12; seed++) {
            var run = new UUID(seed, seed * 19L + 20);
            var course = AdventureCourse.plan(run, 7710);
            assertThat(course).isEqualTo(AdventureCourse.plan(run, 7710));
            assertThat(course).extracting(AdventureRace.ObjectOnRoad::id).doesNotHaveDuplicates();
            assertThat(course).extracting(AdventureRace.ObjectOnRoad::kind)
                .contains(AdventureRace.Item.MINI_FUEL, AdventureRace.Item.NITRO)
                .doesNotContain(AdventureRace.Item.BUBBLE, AdventureRace.Item.LEAVES, AdventureRace.Item.MINI_REPAIR);
            var rows = course.stream().filter(object -> object.kind().obstacle())
                .collect(Collectors.groupingBy(AdventureRace.ObjectOnRoad::distance, java.util.TreeMap::new, Collectors.toList()));
            assertThat(rows.values()).anyMatch(row -> row.size() == 2);
            double previous = 0;
            for (var row : rows.entrySet()) {
                assertThat(row.getKey() - previous).isGreaterThanOrEqualTo(200);
                assertThat(row.getValue()).hasSizeBetween(1, 2).extracting(AdventureRace.ObjectOnRoad::lane)
                    .doesNotHaveDuplicates().allMatch(lane -> lane >= 0 && lane <= 2);
                previous = row.getKey();
            }
        }
    }

    @Test
    void fuelStopWarnsBeforeSlowingAndNeverRestoresCollisionDamage() {
        UUID run = new UUID(45, 72);
        var race = new AdventureRace(run, 2);
        var first = AdventureCourse.plan(run, race.telemetry().finish()).getFirst();
        race.start(0);
        boolean hit = false;
        long warnedAt = 0;
        long approachedAt = 0;
        int warningDuration = 0;
        for (long time = 50; time < 25_000 && !race.inStation(); time += 50) {
            var before = race.telemetry();
            if (!hit) race.steer(first.lane());
            race.stepTo(time, true);
            var after = race.telemetry();
            if (!hit && after.impactId() == first.id()) {
                assertThat(after.condition()).isEqualTo(100 - first.kind().damage);
                hit = true;
                assertThat(race.callStation()).isTrue();
                assertThat(race.phase()).isEqualTo(STATION_WARNING);
                assertThat(race.telemetry().entry().type()).isEqualTo(AdventureRace.Service.FUEL);
                warningDuration = race.telemetry().entry().phaseDurationMs();
                warnedAt = time;
            }
            if (before.phase() == STATION_WARNING && after.phase() == STATION_APPROACH) {
                assertThat(time - warnedAt).isEqualTo(warningDuration);
                approachedAt = time;
            }
            if (before.phase() == STATION_APPROACH) {
                assertThat(after.distance()).isGreaterThanOrEqualTo(before.distance());
                assertThat(after.speed()).isLessThan(before.speed());
                if (after.phase() == FUEL_STATION) {
                    assertThat(time - approachedAt).isBetween((long) before.entry().phaseDurationMs(), before.entry().phaseDurationMs() + 49L);
                }
            }
        }
        assertThat(race.phase()).isEqualTo(FUEL_STATION);
        var parked = race.telemetry();
        assertThat(parked.condition()).isEqualTo(85);
        assertThat(parked.fuel()).isLessThan(100);
        race.recoverCorrectAnswer();
        var partial = race.telemetry();
        assertThat(partial.fuel()).isGreaterThan(parked.fuel()).isLessThan(100);
        race.recoverCorrectAnswer();
        assertThat(race.telemetry()).isEqualTo(partial);
        race.answer(AdventureRace.Outcome.FIRST_CORRECT);
        assertThat(race.telemetry().fuel()).isEqualTo(partial.fuel());
        race.recoverCorrectAnswer();
        assertThat(race.telemetry().fuel()).isEqualTo(100);
        assertThat(race.inStation()).isTrue();
        race.answer(AdventureRace.Outcome.FIRST_CORRECT);
        assertThat(race.telemetry().fuel()).isEqualTo(100);
        assertThat(race.telemetry().condition()).isEqualTo(parked.condition());
    }

    @Test
    void courseIsDeterministicAndCannotFinishBeforeItsPlannedStations() {
        UUID id = new UUID(20, 31);
        var a = new AdventureRace(id, 9);
        var b = new AdventureRace(id, 9);
        a.start(0);
        b.start(0);
        int repairs = 0;
        double lastStation = 0;
        for (long time = 50; time <= 180_000 && a.phase() != SUMMARY; time += 50) {
            var frame = a.telemetry();
            var obstacle = frame.objects().stream().filter(item -> item.kind().obstacle()
                && item.distance() >= frame.distance())
                .min(java.util.Comparator.comparingDouble(AdventureRace.ObjectOnRoad::distance));
            int lane = obstacle.map(AdventureRace.ObjectOnRoad::lane).orElse(1);
            assertThat(a.steer(lane)).isEqualTo(b.steer(lane));
            a.stepTo(time, true);
            b.stepTo(time, true);
            assertThat(a.telemetry()).isEqualTo(b.telemetry());
            if (a.inStation()) {
                boolean repair = a.phase() == REPAIR_STATION;
                if (repair) repairs++;
                var parked = a.telemetry();
                double distance = a.telemetry().distance();
                assertThat(distance - lastStation).isGreaterThanOrEqualTo(420);
                lastStation = distance;
                assertThat(a.progress()).isLessThan(1);
                int size = a.view(false).stationSize();
                for (int i = 0; i < size; i++) {
                    a.recoverCorrectAnswer();
                    b.recoverCorrectAnswer();
                    var recovered = a.telemetry();
                    assertThat(a.view(false).stationAnswered()).isEqualTo(i + 1);
                    assertThat(a.inStation()).isTrue();
                    if (repair) assertThat(recovered.fuel()).isEqualTo(parked.fuel());
                    else assertThat(recovered.condition()).isEqualTo(parked.condition());
                    a.answer(AdventureRace.Outcome.FIRST_CORRECT);
                    b.answer(AdventureRace.Outcome.FIRST_CORRECT);
                    assertThat(a.telemetry().fuel()).isEqualTo(recovered.fuel());
                    assertThat(a.telemetry().condition()).isEqualTo(recovered.condition());
                }
                assertThat(a.telemetry().fuel()).isEqualTo(repair ? parked.fuel() : 100);
                assertThat(a.telemetry().condition()).isEqualTo(repair ? 100 : parked.condition());
                assertThatThrownBy(() -> a.answer(AdventureRace.Outcome.SKIPPED)).isInstanceOf(IllegalStateException.class);
            }
        }
        assertThat(repairs).isPositive();
        assertThat(a.phase()).isEqualTo(SUMMARY);
        assertThat(a.progress()).isEqualTo(1);
        assertThat(a.view(false).completedStations()).isEqualTo(5);
        assertThat(a.view(false).learning()).hasSize(9);
    }

    @Test
    void pauseAndDisconnectFreezeClockAndFuelWithoutConsumingStations() {
        var race = new AdventureRace(new UUID(7, 19), 1);
        race.start(0);
        for (long time = 50; time <= 2500; time += 50) race.stepTo(time, true);
        var before = race.telemetry();
        assertThat(race.pause(true, 2500)).isTrue();
        race.stepTo(3500, true);
        assertThat(race.telemetry().distance()).isEqualTo(before.distance());
        assertThat(race.telemetry().fuel()).isEqualTo(before.fuel());
        assertThat(race.steer(0)).isFalse();
        assertThat(race.pause(false, 3500)).isTrue();
        race.stepTo(4000, false);
        race.stepTo(8000, false);
        assertThat(race.telemetry().distance()).isEqualTo(before.distance());
        assertThat(race.telemetry().waiting()).isTrue();
        race.stepTo(8050, true);
        assertThat(race.telemetry().distance()).isEqualTo(before.distance());
        race.stepTo(8100, true);
        assertThat(race.telemetry().distance()).isGreaterThan(before.distance());
        assertThat(race.telemetry().fuel()).isLessThan(before.fuel());
        assertThat(race.view(false).completedStations()).isZero();
        race.finishEarly();
        assertThat(race.complete()).isFalse();
        assertThat(race.progress()).isLessThan(1);
        race.close();
        assertThat(race.steer(1)).isFalse();
    }
}
