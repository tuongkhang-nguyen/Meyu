package com.littleenglishquest;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Server-owned simulation. RoomService invokes it under the room lock. */
final class AdventureRace {
    enum Phase { READY, COUNTDOWN, DRIVING, STATION_WARNING, STATION_APPROACH, FUEL_STATION, REPAIR_STATION,
        STATION_COMPLETE, DEPARTING, FINISHING, SUMMARY, CLOSED }
    enum Service { FUEL, REPAIR }
    enum Item {
        // BUBBLE and LEAVES are retained for snapshots from runs using the older course.
        CONE(15, 19), CRATE(20, 24), ROCK(25, 25), PUDDLE(5, 26), BALL(10, 18), BUBBLE(0, 21),
        TIRES(12, 24), WORK_SIGN(8, 21), LEAVES(0, 23),
        STAR(0, 18), MINI_FUEL(0, 18), MINI_REPAIR(0, 18), NITRO(0, 18), SPEED_PAD(0, 0), TREASURE(0, 26),
        WORK_BARRIER(6, 24);

        final int damage;
        final int radius;
        Item(int damage, int radius) { this.damage = damage; this.radius = radius; }
        boolean obstacle() { return ordinal() < STAR.ordinal() || this == WORK_BARRIER; }
    }
    enum Outcome { FIRST_CORRECT, ASSISTED, INCORRECT, SKIPPED }
    record ObjectOnRoad(int id, int lane, double distance, Item kind, Integer eventId) {
        ObjectOnRoad(int id, int lane, double distance, Item kind) { this(id, lane, distance, kind, null); }
    }
    record Pickup(int id, int lane, Item kind, int amount, double distance, Integer eventId) {}
    record StationEntry(Service type, double distance, double approach, int phaseDurationMs) {}
    record StartCue(String value, int elapsedMs) {}
    record Telemetry(long tick, Phase phase, int phaseMs, double distance, double finish, double speed,
                     int lane, double fuel, int condition, int stars, boolean paused, boolean waiting,
                     boolean nitro, double boostStrength, int boostRemainingMs, Item impact, int impactId, Pickup pickup,
                     StationEntry entry, RoadEvents.View roadEvent, List<ObjectOnRoad> objects, StartCue startCue) {}
    record View(Telemetry telemetry, Service service, int stations, int completedStations, int stationSize,
                int stationAnswered, boolean hint, boolean retryAvailable, boolean complete, List<Outcome> learning) {}

    static final int STEP = 50;
    static final double LANE_STEP = .4;
    static final double CAR_HALF_WIDTH = .24;
    static final double MAX_DRIVE_SPEED = 168;
    // Keep the scheduled approach near the low-fuel threshold at the normal consumption rate.
    private static final int STATION_SPACING = 1680;
    private static final int MIN_LEG = 420;
    private static final int APPROACH = 95;
    private static final int WARNING_MS = 1000;
    private static final double APPROACH_RATE = 1.6;
    private static final int LOW_RESOURCE = 25;
    private static final int INTRO_BUFFER = 135;
    private static final int STATION_BUFFER = 55;
    private static final int FINAL_STRETCH = 510;
    private static final int ROAD_SIGHT = 560;
    private static final int COUNTDOWN_BEAT = 770;
    private static final int GO_MS = 740;
    private static final int IMPACT_GRACE_MS = 1500;
    private static final int NITRO_MS = 1350;
    private static final int SPEED_PAD_MS = 3400;
    private static final int TREASURE_NITRO_MS = 3000;
    private static final double NITRO_STRENGTH = .25;
    private static final double MAX_BOOST = .40;
    private static final double BOOST_RAMP = .055;
    private static final int SUPPLY_BONUS = 12;
    private static final double FUEL_PER_DISTANCE = .0616;
    private final UUID run;
    private final int questions;
    private final List<ObjectOnRoad> road;
    private final RoadEvents roadEvents;
    private final List<RoadEvents.Reservation> reservations = new ArrayList<>();
    private final Set<Integer> handled = new HashSet<>();
    private final List<Outcome> learning = new ArrayList<>();
    private int cursor;
    private long lastTime;
    private long tick;
    private int elapsed;
    private int immunity;
    private int boost;
    private double boostTarget;
    private double boostStrength;
    private int impactId;
    private Pickup pickup;
    private double distance;
    private double visibleThrough = Double.NEGATIVE_INFINITY;
    private double lastStation;
    private double finishDistance;
    private double target;
    private double warningStart;
    private double warningDistance;
    private double warningBrake;
    private boolean warningFromRest;
    private double approachStart;
    private int approachMs;
    private double lanePosition = 1;
    private double fuel = 100;
    private int condition = 100;
    private int lane = 1;
    private int stars;
    private int completed;
    private int filled;
    private boolean currentQuestionRecovered;
    private boolean miniFuel;
    private boolean paused;
    private boolean waiting;
    private boolean hint;
    private boolean complete;
    private Item impact;
    private Service service;
    private Phase phase = Phase.READY;

    AdventureRace(UUID run, int questions) {
        if (questions < 1) throw new IllegalArgumentException("Adventure needs a question deck");
        this.run = run;
        this.questions = questions;
        this.finishDistance = stations() * STATION_SPACING + FINAL_STRETCH;
        road = AdventureCourse.plan(run, finish());
        roadEvents = new RoadEvents(run, questions);
    }

    void start(long now) {
        if (phase != Phase.READY) throw new IllegalStateException("Adventure already started");
        lastTime = now;
        reserveNextLeg();
        transition(Phase.COUNTDOWN);
    }

    Phase phase() { return phase; }
    long tick() { return tick; }
    boolean inStation() { return phase == Phase.FUEL_STATION || phase == Phase.REPAIR_STATION; }
    boolean paused() { return paused; }
    int completedStations() { return completed; }
    boolean hint() { return hint; }
    boolean complete() { return complete; }
    int nextQuestion() { return learning.size(); }
    double progress() { return complete ? 1 : Math.min(.99, distance / finish()); }
    int stations() { return (questions + 1) / 2; }
    boolean stationReady() { return inStation() && filled == stationSize(); }
    private int stationSize() { return Math.min(2, questions - 2 * completed); }
    private double finish() { return finishDistance; }
    private double scheduledStation() { return lastStation + STATION_SPACING; }

    boolean steer(int next) {
        if (phase != Phase.DRIVING || paused || waiting || next < 0 || next > 2 || next == lane) return false;
        var crossing = roadEvents.crossing();
        if (crossing != null && !crossing.steering()) return false;
        // The latest input only sets a target. The fixed step still limits lateral movement.
        lane = next;
        tick++;
        return true;
    }

    boolean pause(boolean value, long now) {
        if (phase != Phase.DRIVING && phase != Phase.COUNTDOWN && phase != Phase.DEPARTING
                && phase != Phase.STATION_WARNING && phase != Phase.STATION_APPROACH
                && phase != Phase.FINISHING && phase != Phase.STATION_COMPLETE) return false;
        if (paused == value) return false;
        paused = value;
        lastTime = now;
        tick++;
        return true;
    }

    boolean callStation() {
        if (phase != Phase.DRIVING || paused || waiting || completed >= stations()) return false;
        var crossing = roadEvents.crossing();
        if (crossing != null) {
            if (crossing.stationPending()) return false;
            if (crossing.deferStation()) {
                tick++;
                return true;
            }
        }
        warnForStation();
        return true;
    }

    void showHint() {
        if (!inStation()) throw new IllegalStateException("No learning station");
        hint = true;
    }

    void recoverCorrectAnswer() {
        if (!inStation() || currentQuestionRecovered || filled >= stationSize()) return;
        int remaining = stationSize() - filled;
        if (service == Service.FUEL) fuel += (100 - fuel) / remaining;
        else condition += Math.ceilDiv(100 - condition, remaining);
        filled++;
        currentQuestionRecovered = true;
    }

    void answer(Outcome outcome) {
        answer(outcome, false);
    }

    void answer(Outcome outcome, boolean reviewFollows) {
        if (!inStation() || !currentQuestionRecovered) throw new IllegalStateException("No recovered station question");
        learning.add(outcome);
        hint = false;
        currentQuestionRecovered = false;
        if (stationReady() && !reviewFollows) finishStation();
    }

    void finishStation() {
        if (!stationReady() || currentQuestionRecovered) throw new IllegalStateException("Unfinished station questions");
        completed++;
        lastStation = distance;
        finishDistance = lastStation + (stations() - completed) * STATION_SPACING + FINAL_STRETCH;
        miniFuel = false;
        immunity = 0;
        clearBoost();
        hint = false;
        reserveNextLeg();
        transition(Phase.STATION_COMPLETE);
    }

    void finishEarly() {
        paused = waiting = false;
        service = null;
        clearRoadEvent();
        transition(Phase.SUMMARY);
    }

    void close() {
        clearRoadEvent();
        transition(Phase.CLOSED);
    }

    private void transition(Phase next) {
        phase = next;
        elapsed = 0;
        tick++;
        rememberVisibleRoad();
    }

    private void warnForStation() {
        service = plannedService();
        target = Math.min(scheduledStation(), Math.max(distance + 155, lastStation + MIN_LEG));
        warningStart = distance;
        double speedAtRequest = speed();
        warningFromRest = speedAtRequest < 1;
        warningDistance = Math.min((target - distance) * .45, warningFromRest ? 34 : speedAtRequest * .95);
        warningBrake = warningFromRest ? 0 : Math.min(.56, (speedAtRequest * WARNING_MS / (warningDistance * 1000) - 1) / 5);
        clearRoadEvent();
        transition(Phase.STATION_WARNING);
    }

    private Service plannedService() { return condition <= LOW_RESOURCE ? Service.REPAIR : Service.FUEL; }

    private void advanceStationWarning() {
        double time = Math.min(1, (double) elapsed / WARNING_MS);
        distance = warningStart + warningDistance * (warningFromRest ? time * time
            : (1 - warningBrake) * time + warningBrake * (1 - Math.pow(1 - time, 6)));
        if (elapsed >= WARNING_MS) {
            approachStart = distance;
            double entrySpeed = warningDistance * (warningFromRest ? 2 : 1 - warningBrake) * 1000 / WARNING_MS;
            approachMs = (int) Math.max(1850, Math.min(5300, APPROACH_RATE * 1000 * (target - approachStart) / entrySpeed));
            transition(Phase.STATION_APPROACH);
        }
    }

    private double approachTime() {
        return Math.min(1, (double) elapsed / approachMs);
    }

    void stepTo(long now, boolean connected) {
        if (phase == Phase.READY || phase == Phase.SUMMARY || phase == Phase.CLOSED) return;
        if (waiting != !connected) {
            waiting = !connected;
            lastTime = now;
            tick++;
        }
        if (paused || waiting || inStation()) {
            lastTime = now;
            return;
        }
        long available = Math.max(0, (now - lastTime) / STEP);
        long steps = Math.min(5, available);
        lastTime += available * STEP;
        for (int i = 0; i < steps; i++) {
            Phase before = phase;
            step();
            if (before != phase) break;
        }
    }

    private void step() {
        tick++;
        elapsed += STEP;
        var crossing = roadEvents.crossing();
        if (crossing == null || crossing.steering())
            lanePosition += Math.clamp(lane - lanePosition, -LANE_STEP, LANE_STEP);
        switch (phase) {
            case COUNTDOWN -> { if (elapsed >= 3 * COUNTDOWN_BEAT) transition(Phase.DRIVING); }
            case DRIVING -> drive();
            case STATION_WARNING -> advanceStationWarning();
            case STATION_APPROACH -> {
                double time = approachTime();
                distance = approachStart + (target - approachStart) * time * (APPROACH_RATE - time * (.2 + .4 * time));
                if (time == 1) {
                    distance = target;
                    lane = 1;
                    filled = 0;
                    transition(service == Service.REPAIR ? Phase.REPAIR_STATION : Phase.FUEL_STATION);
                }
            }
            case STATION_COMPLETE -> {
                if (elapsed >= 850) {
                    filled = 0;
                    transition(Phase.DEPARTING);
                }
            }
            case DEPARTING -> {
                distance += speed() * STEP / 1000;
                if (elapsed >= 700) {
                    service = null;
                    transition(Phase.DRIVING);
                }
            }
            case FINISHING -> {
                distance = Math.min(finish(), distance + speed() * STEP / 1000);
                if (elapsed >= 1300 && distance == finish()) {
                    complete = true;
                    transition(Phase.SUMMARY);
                }
            }
            default -> { }
        }
        rememberVisibleRoad();
    }

    private void drive() {
        var crossing = roadEvents.crossing();
        double previousDistance = distance;
        double normal = drivingSpeed();
        distance = crossing == null ? distance + normal * STEP / 1000 : crossing.advance(STEP, distance, normal);
        double movement = distance - previousDistance;
        fuel = Math.max(0, fuel - movement * FUEL_PER_DISTANCE);
        immunity = Math.max(0, immunity - STEP);
        boost = Math.max(0, boost - STEP);
        double throttle = boost > 0 ? boostTarget : 0;
        boostStrength += Math.clamp(throttle - boostStrength, -BOOST_RAMP, BOOST_RAMP);
        if (boost == 0 && boostStrength == 0) boostTarget = 0;
        if (crossing != null) {
            if (!crossing.steering()) {
                lane = (int) Math.round(lanePosition);
                clearBoost();
                return;
            }
            if (crossing.stationReady()) {
                warnForStation();
                return;
            }
        }
        while (cursor < road.size() && road.get(cursor).distance() + 28 < distance) cursor++;
        if (!stationDue() && distance < finish() - APPROACH) advanceRoadEvents();
        for (int i = cursor; i < road.size(); i++) {
            var object = road.get(i);
            if (object.distance() - distance > 28) break;
            if (!visibleOnLeg(object) || Math.abs(lanePosition - object.lane()) > .46
                    || Math.abs(object.distance() - distance) > object.kind().radius || !handled.add(object.id())) continue;
            if (!object.kind().obstacle()) {
                collect(object);
            } else hitObstacle(object);
        }
        if (stationDue()) {
            warnForStation();
        } else if (completed == stations() && distance >= finish() - APPROACH) {
            clearRoadEvent();
            lane = 1;
            transition(Phase.FINISHING);
        }
    }

    private boolean stationDue() {
        return completed < stations() && ((distance - lastStation >= MIN_LEG && (fuel == 0 || condition <= LOW_RESOURCE))
            || distance >= scheduledStation() - APPROACH);
    }

    private void advanceRoadEvents() {
        double boundary = completed < stations() ? scheduledStation() - APPROACH : finish() - APPROACH;
        var reservation = roadEvents.advance(STEP, distance, boundary, fuel, condition, FUEL_PER_DISTANCE,
            immunity > 0, boost > 0 || boostStrength > 0, visibleThrough);
        if (reservation != null) reservations.add(reservation);
        var contact = roadEvents.contact(distance, lanePosition, fuel);
        if (contact == null) return;
        var object = contact.object();
        if (object.kind().obstacle()) {
            hitObstacle(object);
        } else if (object.kind() == Item.SPEED_PAD) {
            engageBoost(SPEED_PAD_MS, MAX_BOOST);
            pickup = new Pickup(object.id(), object.lane(), Item.NITRO, 0, object.distance(), object.eventId());
        } else if (object.kind() == Item.TREASURE) {
            treasureReward(object, contact.reward());
        } else {
            collect(object);
        }
    }

    private void reserveNextLeg() {
        double boundary = completed < stations() ? scheduledStation() - APPROACH : finish() - APPROACH;
        var reservation = roadEvents.prepareLeg(distance, boundary, fuel, condition, FUEL_PER_DISTANCE, visibleThrough);
        if (reservation != null) reservations.add(reservation);
    }

    private double legVisibilityEnd() {
        return completed == stations() ? finish() - 145 : scheduledStation() - APPROACH - STATION_BUFFER;
    }

    private void rememberVisibleRoad() {
        if (phase == Phase.DRIVING || phase == Phase.COUNTDOWN || phase == Phase.DEPARTING)
            visibleThrough = Math.max(visibleThrough, Math.min(distance + ROAD_SIGHT, legVisibilityEnd()));
    }

    private void hitObstacle(ObjectOnRoad object) {
        if (immunity != 0) return;
        immunity = IMPACT_GRACE_MS;
        condition = Math.max(0, condition - object.kind().damage);
        impact = object.kind();
        impactId = object.id();
    }

    private void treasureReward(ObjectOnRoad chest, RoadEvents.Reward reward) {
        switch (reward) {
            case STARS -> {
                stars += 5;
                pickup = new Pickup(chest.id(), chest.lane(), Item.STAR, 5, chest.distance(), chest.eventId());
            }
            case FUEL -> {
                double before = fuel;
                fuel = Math.min(100, fuel + 15);
                pickup = new Pickup(chest.id(), chest.lane(), Item.MINI_FUEL, (int) Math.round(fuel - before),
                    chest.distance(), chest.eventId());
            }
            case NITRO -> {
                engageBoost(TREASURE_NITRO_MS, NITRO_STRENGTH);
                pickup = new Pickup(chest.id(), chest.lane(), Item.NITRO, 0, chest.distance(), chest.eventId());
            }
        }
    }

    private void engageBoost(int duration, double strength) {
        boostTarget = boost > 0 ? Math.max(boostTarget, strength) : strength;
        boost = Math.max(boost, duration);
    }

    private void clearBoost() {
        boost = 0;
        boostTarget = boostStrength = 0;
    }

    private void clearRoadEvent() {
        roadEvents.cancel();
        clearBoost();
        if (pickup != null && pickup.eventId() != null) pickup = null;
    }

    private void collect(ObjectOnRoad object) {
        switch (object.kind()) {
            case STAR -> stars++;
            case MINI_FUEL -> {
                miniFuel = true;
                fuel = Math.min(100, fuel + SUPPLY_BONUS);
            }
            case MINI_REPAIR -> { return; } // Older road snapshots may still reference this item.
            case NITRO -> engageBoost(NITRO_MS, NITRO_STRENGTH);
            default -> throw new IllegalArgumentException("Not a collectible");
        }
        int amount = object.kind() == Item.STAR ? 1 : object.kind() == Item.MINI_FUEL ? SUPPLY_BONUS : 0;
        pickup = new Pickup(object.id(), object.lane(), object.kind(), amount, object.distance(), object.eventId());
    }

    private boolean visibleOnLeg(ObjectOnRoad object) {
        if (object.distance() <= lastStation + INTRO_BUFFER || object.distance() >= legVisibilityEnd()
                || object.kind() == Item.MINI_FUEL && miniFuel) return false;
        for (var reservation : reservations) {
            if (reservation.contains(object.distance())) return false;
        }
        return true;
    }

    private double speed() {
        if (paused || waiting) return 0;
        return switch (phase) {
            case DRIVING -> roadEvents.crossing() == null ? drivingSpeed() : roadEvents.crossing().speed(drivingSpeed());
            case STATION_WARNING -> warningDistance * (warningFromRest ? 2 * (double) elapsed / WARNING_MS
                : 1 - warningBrake + 6 * warningBrake * Math.pow(1 - (double) elapsed / WARNING_MS, 5)) * 1000 / WARNING_MS;
            case STATION_APPROACH -> APPROACH_RATE * 1000 * (target - approachStart)
                * (1 - approachTime()) * (1 + .75 * approachTime()) / approachMs;
            case DEPARTING -> 77;
            case FINISHING -> 96;
            default -> 0;
        };
    }

    private double drivingSpeed() {
        double work = roadEvents.workSpeed(distance);
        double throttle = work + boostStrength * Math.clamp((work - .80) / .20, 0, 1);
        double launch = completed == 0 ? Math.min(1, (double) elapsed / GO_MS) : 1;
        return (104 + 16 * progress()) * launch * launch * (3 - 2 * launch) * (immunity > 1100 ? .66 * work : throttle);
    }

    private StartCue startCue() {
        if (phase == Phase.COUNTDOWN) return new StartCue(Integer.toString(3 - elapsed / COUNTDOWN_BEAT), elapsed % COUNTDOWN_BEAT);
        if (phase == Phase.DRIVING && completed == 0 && elapsed < GO_MS) return new StartCue("go", elapsed);
        return null;
    }

    Telemetry telemetry() {
        var nearby = new ArrayList<ObjectOnRoad>();
        if (phase == Phase.DRIVING || phase == Phase.COUNTDOWN || phase == Phase.DEPARTING) {
            for (int i = cursor; i < road.size(); i++) {
                var object = road.get(i);
                if (object.distance() - distance > ROAD_SIGHT) break;
                if (visibleOnLeg(object) && !handled.contains(object.id())) nearby.add(object);
            }
        }
        StationEntry entry = phase == Phase.STATION_WARNING || phase == Phase.STATION_APPROACH || phase == Phase.DEPARTING
            ? new StationEntry(service, target, phase == Phase.STATION_APPROACH ? approachTime() : 0,
                phase == Phase.STATION_WARNING ? WARNING_MS : phase == Phase.STATION_APPROACH ? approachMs : 700)
            : completed < stations() && phase == Phase.DRIVING
                ? new StationEntry(plannedService(), scheduledStation(), 0, 0) : null;
        if (phase == Phase.DRIVING) roadEvents.appendObjects(nearby, distance + ROAD_SIGHT);
        return new Telemetry(tick, phase, elapsed, distance, finish(), speed(), lane, fuel, condition, stars, paused, waiting,
            boost > 0 || boostStrength > 0, boostStrength / MAX_BOOST, boost, impact, impactId, pickup, entry,
            phase == Phase.DRIVING ? roadEvents.view() : null,
            List.copyOf(nearby), startCue());
    }

    View view(boolean retryAvailable) {
        return new View(telemetry(), service, stations(), completed, phase == Phase.STATION_COMPLETE ? filled : stationSize(),
            filled, hint, retryAvailable, complete, List.copyOf(learning));
    }

    UUID run() { return run; }
}
