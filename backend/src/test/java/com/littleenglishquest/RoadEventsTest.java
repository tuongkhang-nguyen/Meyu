package com.littleenglishquest;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.Test;

import static com.littleenglishquest.AdventureRace.Item.*;
import static com.littleenglishquest.AdventureRace.Phase.*;
import static com.littleenglishquest.RoadEvents.Type.*;
import static org.assertj.core.api.Assertions.*;

class RoadEventsTest {
    @Test
    void seededDirectorRespectsClearanceCooldownAndBudgets() {
        var director = new RoadEvents(new UUID(5, 14), 16);
        var copy = new RoadEvents(new UUID(5, 14), 16);
        var counts = new EnumMap<RoadEvents.Type, Integer>(RoadEvents.Type.class);
        var objectIds = new HashSet<Integer>();
        RoadEvents.Type previous = null;
        int lastEnd = 0;
        for (int tick = 1; tick <= 5500; tick++) {
            double distance = tick * 5.4;
            var reservation = director.advance(50, distance, 35_000, 100, 100, .0616, false, false, Double.NEGATIVE_INFINITY);
            assertThat(copy.advance(50, distance, 35_000, 100, 100, .0616, false, false, Double.NEGATIVE_INFINITY)).isEqualTo(reservation);
            var event = director.view();
            assertThat(copy.view()).isEqualTo(event);
            if (event != null && event.state() == RoadEvents.State.COMPLETED) lastEnd = tick;
            if (reservation == null) continue;
            assertThat(event.type()).isNotEqualTo(previous);
            assertThat(tick - lastEnd).isGreaterThanOrEqualTo(lastEnd == 0 ? 33 : 120);
            assertThat(reservation.contains(event.start())).isTrue();
            assertThat(reservation.contains(event.end())).isTrue();
            previous = event.type();
            counts.merge(event.type(), 1, Integer::sum);
            var objects = new ArrayList<AdventureRace.ObjectOnRoad>();
            director.appendObjects(objects, event.end());
            if (event.type() == ANIMAL_CROSSING) assertThat(objects).isEmpty();
            else if (event.type() == ROADWORKS) assertThat(objects).anyMatch(object -> object.kind() == WORK_BARRIER);
            else assertThat(objects).hasSize(event.type() == STAR_RUSH ? 12 : 1);
            for (var object : objects) {
                assertThat(object.eventId()).isEqualTo(event.id());
                assertThat(objectIds.add(object.id())).isTrue();
            }
            if (event.type() == STAR_RUSH) {
                for (int i = 1; i < objects.size(); i++) {
                    assertThat(Math.abs(objects.get(i).lane() - objects.get(i - 1).lane())).isLessThanOrEqualTo(1);
                }
            }
        }
        assertThat(counts.values().stream().mapToInt(Integer::intValue).sum()).isBetween(5, 8);
        assertThat(counts.getOrDefault(STAR_RUSH, 0)).isLessThanOrEqualTo(2);
        assertThat(counts.getOrDefault(SPEED_ZONE, 0)).isLessThanOrEqualTo(2);
        var blocked = new RoadEvents(new UUID(5, 14), 5);
        for (int i = 0; i < 220; i++) {
            assertThat(blocked.advance(50, 250, 1000, 100, 100, .0616, false, false, Double.NEGATIVE_INFINITY)).isNull();
            assertThat(blocked.advance(50, 250, 4000, 25, 100, .0616, false, false, Double.NEGATIVE_INFINITY)).isNull();
            assertThat(blocked.advance(50, 250, 4000, 100, 25, .0616, false, false, Double.NEGATIVE_INFINITY)).isNull();
        }
        assertThat(blocked.view()).isNull();
    }

    @Test
    void reservationMovesBeyondPublishedObjectsAndSkipsWindowsThatNoLongerFit() {
        var director = new RoadEvents(new UUID(5, 14), 5);
        var reservation = director.advance(3000, 300, 1585, 100, 100, .0616, false, false, 780);
        assertThat(reservation).isNotNull();
        assertThat(reservation.from()).isGreaterThan(780);
        assertThat(reservation.to()).isLessThan(1585);
        var blocked = new RoadEvents(new UUID(5, 14), 5);
        assertThat(blocked.advance(3000, 450, 1585, 100, 100, .0616, false, false, 1010)).isNull();
        assertThat(blocked.view()).isNull();
    }

    @Test
    void publishedObjectsKeepTheirTypeAndPositionAcrossEventActivationAndLegChanges() {
        for (int seed = 0; seed < 24; seed++) {
            var drive = new Drive(new UUID(seed, 19L * seed + 17));
            var seen = new HashMap<Integer, AdventureRace.ObjectOnRoad>();
            var previous = drive.race.telemetry();
            for (int step = 0; step < 1100 && drive.race.phase() != SUMMARY; step++) {
                drive.advance((step / 11) % 3);
                var current = drive.race.telemetry();
                var visible = new HashSet<Integer>();
                for (var object : current.objects()) {
                    assertThat(visible.add(object.id())).isTrue();
                    var original = seen.putIfAbsent(object.id(), object);
                    if (original != null) assertThat(object).isEqualTo(original);
                }
                if (current.phase() == DRIVING && (previous.phase() == COUNTDOWN || previous.phase() == DRIVING)) {
                    for (var object : previous.objects()) {
                        if (object.eventId() == null && object.kind().obstacle() && object.distance() - current.distance() > 28)
                            assertThat(visible).contains(object.id());
                    }
                }
                if (step == 104 && drive.race.phase() == DRIVING) {
                    drive.assertFrozenAndReconnected(current);
                    current = drive.race.telemetry();
                }
                if (step == 125 && drive.race.phase() == DRIVING) drive.race.callStation();
                if (drive.race.inStation()) {
                    int size = drive.race.view(false).stationSize();
                    for (int question = 0; question < size; question++) {
                        drive.race.recoverCorrectAnswer();
                        drive.race.answer(AdventureRace.Outcome.FIRST_CORRECT);
                    }
                }
                previous = current;
            }
        }
    }

    @Test
    void startingCueFreezesAndTheWorldStaysStillUntilGo() {
        var drive = new Drive(new UUID(43, 19));
        var cues = new ArrayList<String>();
        for (int i = 0; i <= 47; i++) {
            var frame = drive.race.telemetry();
            String cue = frame.startCue().value();
            if (cues.isEmpty() || !cue.equals(cues.getLast())) cues.add(cue);
            assertThat(frame.distance()).isZero();
            assertThat(frame.fuel()).isEqualTo(100);
            if (frame.phase() == COUNTDOWN) {
                assertThat(frame.roadEvent()).isNull();
                assertThat(drive.race.steer(0)).isFalse();
            }
            if (i == 20) {
                assertThat(cue).isEqualTo("2");
                drive.assertFrozenAndReconnected(frame);
                assertThat(drive.race.telemetry().startCue()).isEqualTo(frame.startCue());
            }
            if (i < 47) drive.advance(1);
        }
        assertThat(cues).containsExactly("3", "2", "1", "go");
        var launch = drive.race.telemetry();
        assertThat(launch.speed()).isZero();
        drive.advance(1);
        assertThat(drive.race.telemetry().speed()).isPositive().isLessThan(15);
        drive.advance(1);
        assertThat(drive.race.telemetry().distance()).isPositive();
    }

    @Test
    void scheduledRowsAreClearedAndStarContactsCannotReplayAcrossPauseOrReconnect() {
        var drive = firstEvent(STAR_RUSH);
        var event = drive.race.telemetry().roadEvent();
        var original = AdventureCourse.plan(drive.race.run(), drive.race.telemetry().finish());
        assertThat(original).anyMatch(item -> item.kind().obstacle() && item.distance() >= event.start() && item.distance() <= event.end());
        var target = drive.race.telemetry().objects().stream().filter(item -> item.eventId() != null).findFirst().orElseThrow();
        drive.collect(target);
        var frame = drive.race.telemetry();
        assertThat(frame.pickup().kind()).isEqualTo(STAR);
        assertThat(frame.pickup().amount()).isEqualTo(1);
        assertThat(frame.objects()).noneMatch(item -> item.id() == target.id());
        assertThat(frame.objects()).noneMatch(item -> item.kind().obstacle()
            && item.distance() >= event.start() - 30 && item.distance() <= event.end() + 30);
        drive.assertFrozenAndReconnected(frame);
        drive.advance(target.lane());
        assertThat(drive.race.telemetry().stars()).isEqualTo(frame.stars());
        assertThat(drive.race.telemetry().pickup()).isEqualTo(frame.pickup());
    }

    @Test
    void speedPadUsesOneSmoothBoostAndManualStationRequestImmediatelyClearsIt() {
        var drive = firstEvent(SPEED_ZONE);
        var target = drive.race.telemetry().objects().stream().filter(item -> item.kind() == SPEED_PAD).findFirst().orElseThrow();
        drive.collect(target);
        var afterPad = drive.race.telemetry();
        assertThat(afterPad.boostRemainingMs()).isEqualTo(3400);
        drive.assertFrozenAndReconnected(afterPad);
        for (int i = 0; i < 9; i++) {
            var before = drive.race.telemetry();
            drive.advance(i % 3);
            var after = drive.race.telemetry();
            assertThat(after.boostRemainingMs()).isEqualTo(before.boostRemainingMs() - 50);
            assertThat(after.boostStrength()).isGreaterThanOrEqualTo(before.boostStrength()).isLessThanOrEqualTo(1);
            assertThat(before.fuel() - after.fuel()).isCloseTo((after.distance() - before.distance()) * .0616, within(.000001));
        }
        assertThat(drive.race.telemetry().boostStrength()).isEqualTo(1);
        assertThat(drive.race.callStation()).isTrue();
        var warning = drive.race.telemetry();
        assertThat(warning.phase()).isEqualTo(STATION_WARNING);
        assertThat(warning.roadEvent()).isNull();
        assertThat(warning.boostRemainingMs()).isZero();
        assertThat(warning.pickup()).isNull();
        assertThat(warning.objects()).isEmpty();
        for (int i = 0; i < 150 && !drive.race.inStation(); i++) drive.advance(1);
        assertThat(drive.race.inStation()).isTrue();
        assertThat(drive.race.completedStations()).isZero();
    }

    @Test
    void speedPadDoesNotRequireDrivingOverItAndLosesPowerGraduallyWhenUsed() {
        var missed = firstEvent(SPEED_ZONE);
        var used = firstEvent(SPEED_ZONE);
        var pad = used.race.telemetry().objects().stream().filter(item -> item.kind() == SPEED_PAD).findFirst().orElseThrow();
        int otherLane = (pad.lane() + 1) % 3;
        while (missed.race.telemetry().distance() <= pad.distance() + RoadEvents.PAD_LENGTH + 20) {
            missed.advance(otherLane);
            assertThat(missed.race.telemetry().boostStrength()).isZero();
        }
        used.collect(pad);
        boolean easedOut = false;
        for (int i = 0; i < 90 && used.race.telemetry().nitro(); i++) {
            var before = used.race.telemetry();
            used.advance(pad.lane());
            var after = used.race.telemetry();
            assertThat(after.phase()).isEqualTo(DRIVING);
            assertThat(after.condition()).isEqualTo(before.condition());
            assertThat(after.boostStrength()).isBetween(0d, 1d);
            if (after.boostStrength() < before.boostStrength()) {
                assertThat(before.boostStrength() - after.boostStrength()).isLessThan(.14);
                easedOut = true;
            }
        }
        assertThat(easedOut).isTrue();
        assertThat(used.race.telemetry().nitro()).isFalse();
    }

    @Test
    void treasureRewardIsSeededPrivateAndIdempotentWithFullFuelFallback() {
        var seen = new HashSet<RoadEvents.Reward>();
        for (int seed = 1; seed < 200 && seen.size() < 3; seed++) {
            var run = new UUID(seed, 73);
            var normal = new RoadEvents(run, 5);
            var full = new RoadEvents(run, 5);
            for (int tick = 1; tick < 60; tick++) {
                double distance = tick * 5;
                if (normal.advance(50, distance, 1680, 100, 100, .0616, false, false, Double.NEGATIVE_INFINITY) == null) continue;
                if (normal.view().type() != TREASURE_ROAD) break;
                full.advance(2950, distance, 1680, 100, 100, .0616, false, false, Double.NEGATIVE_INFINITY);
                assertThat(full.view()).isEqualTo(normal.view());
                assertThat(normal.view().opening()).isNull();
                var objects = new ArrayList<AdventureRace.ObjectOnRoad>();
                normal.appendObjects(objects, 1680);
                var chest = objects.getFirst();
                normal.advance(50, chest.distance(), 1680, 75, 100, .0616, false, false, Double.NEGATIVE_INFINITY);
                full.advance(50, chest.distance(), 1680, 100, 100, .0616, false, false, Double.NEGATIVE_INFINITY);
                var contact = normal.contact(chest.distance(), chest.lane(), 75);
                seen.add(contact.reward());
                var fullContact = full.contact(chest.distance(), chest.lane(), 100);
                assertThat(fullContact.reward()).isEqualTo(contact.reward() == RoadEvents.Reward.FUEL
                    ? RoadEvents.Reward.STARS : contact.reward());
                assertThat(normal.contact(chest.distance(), chest.lane(), 75)).isNull();
                break;
            }
        }
        assertThat(seen).containsExactlyInAnyOrder(RoadEvents.Reward.values());

        var drive = firstEvent(TREASURE_ROAD);
        var chest = drive.race.telemetry().objects().stream().filter(item -> item.kind() == TREASURE).findFirst().orElseThrow();
        drive.collect(chest);
        var collected = drive.race.telemetry();
        assertThat(collected.roadEvent().opening().objectId()).isEqualTo(chest.id());
        assertThat(collected.roadEvent().opening().elapsedMs()).isZero();
        drive.assertFrozenAndReconnected(collected);
        drive.advance(chest.lane());
        assertThat(drive.race.telemetry().roadEvent().opening().elapsedMs()).isEqualTo(50);
        assertThat(drive.race.telemetry().pickup()).isEqualTo(collected.pickup());
        assertThat(drive.race.telemetry().stars()).isEqualTo(collected.stars());
        assertThat(drive.race.telemetry().condition()).isEqualTo(collected.condition());
    }

    @Test
    void roadworksValidatesAContinuousCorridorAtFullSpeedAcrossEveryPattern() {
        double start = 500;
        var patterns = new HashSet<RoadChallenges.Pattern>();
        var random = new Random(27);
        for (int i = 0; i < 40; i++) {
            var works = RoadChallenges.Works.create(start, random, 280);
            assertThat(works).isNotNull();
            patterns.add(works.pattern());
            assertThat(RoadChallenges.Works.safePath(works.sections(), start - 280)).isTrue();
        }
        assertThat(patterns).containsExactlyInAnyOrder(RoadChallenges.Pattern.values());
        assertThat(RoadChallenges.Works.safePath(List.of(new RoadChallenges.Section(100, 220, 0),
            new RoadChallenges.Section(270, 400, 2)), 0)).isFalse();
        assertThat(RoadChallenges.Works.safePath(List.of(new RoadChallenges.Section(100, 220, -1)), 0)).isFalse();
        assertThat(RoadChallenges.Works.safePath(List.of(new RoadChallenges.Section(25, 155, 0)), 0)).isFalse();
    }

    @Test
    void roadworksBarrierCanBeHitOnlyOnceAndRemainsPassable() {
        var drive = firstEvent(ROADWORKS);
        var frame = drive.race.telemetry();
        var section = frame.roadEvent().works().sections().getFirst();
        var barrier = frame.objects().stream().filter(item -> item.kind() == WORK_BARRIER && item.distance() == section.from())
            .findFirst().orElseThrow();
        for (int i = 0; i < 160 && drive.race.telemetry().impactId() != barrier.id(); i++) drive.advance(barrier.lane());
        var struck = drive.race.telemetry();
        assertThat(struck.impactId()).isEqualTo(barrier.id());
        assertThat(struck.condition()).isLessThan(100).isGreaterThan(25);
        assertThat(struck.objects()).contains(barrier);
        for (int i = 0; i < 8; i++) {
            drive.advance(section.clearLane());
            assertThat(drive.race.telemetry().condition()).isEqualTo(struck.condition());
        }
        assertThat(drive.race.telemetry().distance()).isGreaterThan(struck.distance());
        assertThat(drive.race.callStation()).isTrue();
        assertThat(drive.race.telemetry().roadEvent()).isNull();
    }

    @Test
    void animalsHaveRoomToCrossAtNitroSpeedInEitherDirection() {
        double maxSpeed = AdventureRace.MAX_DRIVE_SPEED;
        for (var family : RoadChallenges.Family.values()) {
            for (int direction : new int[]{-1, 1}) {
                var crossing = new RoadChallenges.Crossing(family, direction, 400, false);
                double distance = 0;
                double brakingFrom = -1;
                for (int i = 0; i < 280 && crossing.view().phase() != RoadChallenges.CrossingPhase.COMPLETED; i++) {
                    var before = crossing.view();
                    double previous = distance;
                    double speedBefore = crossing.speed(maxSpeed);
                    distance = crossing.advance(50, distance, maxSpeed);
                    if (before.phase() == RoadChallenges.CrossingPhase.APPROACHING
                            && crossing.view().phase() == RoadChallenges.CrossingPhase.BRAKING) brakingFrom = previous;
                    if (before.phase() == RoadChallenges.CrossingPhase.BRAKING)
                        assertThat(crossing.speed(maxSpeed)).isLessThan(speedBefore);
                    if (!crossing.steering()) {
                        assertThat(distance).isEqualTo(crossing.view().stop()).isLessThan(crossing.view().position() - 60);
                        assertThat(crossing.speed(maxSpeed)).isZero();
                    }
                    if (!before.steering()) assertThat(distance).isEqualTo(previous);
                }
                assertThat(crossing.view().stop() - brakingFrom).isBetween(RoadChallenges.Crossing.brakingDistance(maxSpeed),
                    RoadChallenges.Crossing.brakingDistance(maxSpeed) + maxSpeed * .05);
                assertThat(crossing.view().phase()).isEqualTo(RoadChallenges.CrossingPhase.COMPLETED);
                assertThat(crossing.speed(maxSpeed)).isEqualTo(maxSpeed);
                assertThat(distance).isGreaterThan(crossing.view().stop());
            }
        }
    }

    @Test
    void animalBrakingAndCrossingFreezeAndStationWaitsForTheLastAnimal() {
        var drive = firstEvent(ANIMAL_CROSSING);
        for (int i = 0; i < 120 && drive.race.telemetry().roadEvent().crossing().phase() != RoadChallenges.CrossingPhase.BRAKING; i++)
            drive.advance(1);
        var braking = drive.race.telemetry();
        assertThat(braking.roadEvent().crossing().phase()).isEqualTo(RoadChallenges.CrossingPhase.BRAKING);
        drive.assertFrozenAndReconnected(braking);
        for (int i = 0; i < 80 && drive.race.telemetry().roadEvent().crossing().phase() != RoadChallenges.CrossingPhase.CROSSING; i++)
            drive.advance(0);
        for (int i = 0; i < 20; i++) drive.advance(2);
        var crossing = drive.race.telemetry();
        assertThat(crossing.roadEvent().crossing().phase()).isEqualTo(RoadChallenges.CrossingPhase.CROSSING);
        assertThat(drive.race.steer((crossing.lane() + 1) % 3)).isFalse();
        assertThat(crossing.speed()).isZero();
        assertThat(crossing.distance()).isEqualTo(crossing.roadEvent().crossing().stop());
        assertThat(drive.race.callStation()).isTrue();
        assertThat(drive.race.callStation()).isFalse();
        var queued = drive.race.telemetry();
        assertThat(queued.roadEvent().crossing().stationPending()).isTrue();
        drive.assertFrozenAndReconnected(queued);
        for (int i = 0; i < 90 && drive.race.phase() == DRIVING; i++) {
            drive.advance(2);
            var waiting = drive.race.telemetry();
            assertThat(waiting.distance()).isEqualTo(queued.distance());
            assertThat(waiting.fuel()).isEqualTo(queued.fuel());
            assertThat(waiting.condition()).isEqualTo(queued.condition());
            assertThat(waiting.stars()).isEqualTo(queued.stars());
        }
        var next = drive.race.telemetry();
        assertThat(next.phase()).isEqualTo(STATION_WARNING);
        assertThat(next.roadEvent()).isNull();
        assertThat(next.speed()).isZero();
        drive.advance(2);
        assertThat(drive.race.telemetry().speed()).isPositive();
    }

    private static Drive firstEvent(RoadEvents.Type type) {
        for (int seed = 1; seed < 200; seed++) {
            var drive = new Drive(new UUID(seed, 73));
            for (int tick = 0; tick < 130; tick++) {
                drive.advance(1);
                var event = drive.race.telemetry().roadEvent();
                if (event != null && event.type() != type) break;
                if (event != null && (type == ANIMAL_CROSSING
                        || drive.race.telemetry().objects().stream().anyMatch(item -> item.eventId() != null))) return drive;
            }
        }
        throw new AssertionError("No first event of type " + type);
    }

    private static final class Drive {
        final AdventureRace race;
        long now;

        Drive(UUID run) {
            race = new AdventureRace(run, 5);
            race.start(0);
        }

        void advance(int lane) {
            race.steer(lane);
            race.stepTo(now += 50, true);
        }

        void collect(AdventureRace.ObjectOnRoad target) {
            for (int tick = 0; tick < 150; tick++) {
                advance(target.lane());
                var pickup = race.telemetry().pickup();
                if (pickup != null && pickup.id() == target.id()) return;
            }
            throw new AssertionError("Did not reach " + target);
        }

        void assertFrozenAndReconnected(AdventureRace.Telemetry frame) {
            assertThat(race.pause(true, now)).isTrue();
            race.stepTo(now += 4000, true);
            assertFrozen(frame);
            assertThat(race.pause(false, now)).isTrue();
            race.stepTo(now += 200, false);
            race.stepTo(now += 8000, false);
            assertThat(race.telemetry().waiting()).isTrue();
            assertFrozen(frame);
            race.stepTo(now += 50, true);
            assertThat(race.telemetry().waiting()).isFalse();
            assertFrozen(frame);
        }

        private void assertFrozen(AdventureRace.Telemetry frame) {
            var frozen = race.telemetry();
            assertThat(frozen.roadEvent()).isEqualTo(frame.roadEvent());
            assertThat(frozen.objects()).isEqualTo(frame.objects());
            assertThat(frozen.pickup()).isEqualTo(frame.pickup());
            assertThat(frozen.distance()).isEqualTo(frame.distance());
            assertThat(frozen.fuel()).isEqualTo(frame.fuel());
            assertThat(frozen.boostRemainingMs()).isEqualTo(frame.boostRemainingMs());
        }
    }
}
