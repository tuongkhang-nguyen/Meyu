package com.littleenglishquest;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.UUID;

import static com.littleenglishquest.AdventureRace.Item.*;

/** Run-local event scheduling and contact state, stepped only while driving. */
final class RoadEvents {
    enum Type {
        STAR_RUSH(740, 2), SPEED_ZONE(735, 2), TREASURE_ROAD(650, 8),
        ROADWORKS(RoadChallenges.WORK_LENGTH, 1), ANIMAL_CROSSING(RoadChallenges.CROSSING_LENGTH, 1);

        final int length;
        final int limit;
        Type(int length, int limit) { this.length = length; this.limit = limit; }
    }

    enum State { APPROACHING, ACTIVE, COMPLETED }
    enum Reward { STARS, FUEL, NITRO }
    record Opening(int objectId, int elapsedMs, Reward reward) {}
    record View(int id, Type type, double start, double end, State state, Opening opening, Integer padLength,
                RoadChallenges.Works works, RoadChallenges.CrossingView crossing) {}
    record Contact(AdventureRace.ObjectOnRoad object, Reward reward) {}
    record Reservation(double from, double to) {
        boolean contains(double distance) { return distance >= from && distance <= to; }
    }

    static final int PAD_LENGTH = 70;
    static final int OPENING_MS = 700;
    private static final int LEAD = 280;
    private static final int PREPARED_LEG_LEAD = 400;
    private static final int SAFE_MARGIN = 30; // Includes the largest collision radius.
    private static final int STATION_CLEARANCE = 65;
    private static final int[][] STAR_LANES = {
        {0, 0, 1, 1, 2, 2, 1, 1, 0, 0, 1, 1},
        {1, 0, 0, 0, 1, 2, 2, 2, 1, 0, 0, 1},
        {0, 0, 0, 1, 1, 1, 2, 2, 2, 1, 0, 0},
        {0, 0, 0, 0, 1, 1, 2, 2, 2, 2, 1, 1},
        {1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1},
    };

    private final Random random;
    private final int budget;
    private final EnumMap<Type, Integer> counts = new EnumMap<>(Type.class);
    private int eventId;
    private int objectId;
    private int cooldown;
    private Type previous;
    private Event event;

    private static final class Event {
        final int id;
        final Type type;
        final double start;
        final double end;
        final List<AdventureRace.ObjectOnRoad> objects;
        final Reward treasure;
        final HashSet<Integer> contacted = new HashSet<>();
        final RoadChallenges.Works works;
        final RoadChallenges.Crossing crossing;
        State state = State.APPROACHING;
        Opening opening;
        AdventureRace.ObjectOnRoad openChest;
        AdventureRace.ObjectOnRoad usedPad;

        Event(int id, Type type, double start, List<AdventureRace.ObjectOnRoad> objects, Reward treasure,
              RoadChallenges.Works works, RoadChallenges.Crossing crossing) {
            this.id = id;
            this.type = type;
            this.start = start;
            this.end = start + type.length;
            this.objects = objects;
            this.treasure = treasure;
            this.works = works;
            this.crossing = crossing;
        }
    }

    RoadEvents(UUID run, int questions) {
        random = new Random(run.getMostSignificantBits() ^ Long.rotateLeft(run.getLeastSignificantBits(), 27));
        budget = questions <= 5 ? 2 : questions <= 10 ? 4 : questions <= 15 ? 6 : 8;
        cooldown = random.nextInt(1650, 2801);
    }

    Reservation advance(int dt, double distance, double boundary, double fuel, int condition, double fuelRate,
                        boolean recovering, boolean nitro, double visibleThrough) {
        if (event != null) {
            if (event.opening != null) {
                var opening = event.opening;
                event.opening = opening.elapsedMs() + dt >= OPENING_MS ? null
                    : new Opening(opening.objectId(), opening.elapsedMs() + dt, opening.reward());
            }
            if (distance < event.end) {
                if (distance >= event.start) event.state = State.ACTIVE;
                event.objects.removeIf(object -> object.distance() + (object.kind() == SPEED_PAD ? PAD_LENGTH : 32) < distance);
                if (event.usedPad != null && event.usedPad.distance() + PAD_LENGTH + 18 < distance) event.usedPad = null;
            } else if (event.state == State.COMPLETED) {
                cancel();
            } else {
                event.state = State.COMPLETED;
            }
            return null;
        }

        cooldown = Math.max(0, cooldown - dt);
        if (cooldown > 0 || recovering) return null;
        return reserve(distance, boundary, fuel, condition, fuelRate, nitro, visibleThrough, 0);
    }

    Reservation prepareLeg(double distance, double boundary, double fuel, int condition, double fuelRate, double visibleThrough) {
        if (event != null) return null;
        // Reserve before publishing the leg, but leave enough free driving for any remaining cooldown.
        return reserve(distance, boundary, fuel, condition, fuelRate, false, visibleThrough, cooldown);
    }

    private double startFor(Type type, double distance, double visibleThrough, int remainingCooldown) {
        int lead = remainingCooldown > 0 ? PREPARED_LEG_LEAD : LEAD;
        return Math.ceil(Math.max(distance + Math.max(lead, remainingCooldown * AdventureRace.MAX_DRIVE_SPEED / 1000),
            visibleThrough + margin(type) + 1));
    }

    private static int margin(Type type) { return type == Type.ANIMAL_CROSSING ? 120 : SAFE_MARGIN; }

    private Reservation reserve(double distance, double boundary, double fuel, int condition, double fuelRate,
                                boolean nitro, double visibleThrough, int remainingCooldown) {
        if (eventId == budget || condition <= 25) return null;
        var eligible = new ArrayList<Type>();
        for (var type : Type.values()) {
            double end = startFor(type, distance, visibleThrough, remainingCooldown) + type.length;
            if (type != previous && counts.getOrDefault(type, 0) < type.limit
                    && (!nitro || type != Type.ROADWORKS && type != Type.ANIMAL_CROSSING)
                    && end + STATION_CLEARANCE < boundary && fuel > (end - distance) * fuelRate + 5) eligible.add(type);
        }
        if (eligible.isEmpty()) return null;
        Type type = eligible.get(random.nextInt(eligible.size()));
        var next = spawn(type, eventId + 1, startFor(type, distance, visibleThrough, remainingCooldown));
        if (next == null) return null;
        counts.merge(type, 1, Integer::sum);
        previous = type;
        eventId++;
        event = next;
        return new Reservation(event.start - margin(type), event.end + SAFE_MARGIN);
    }

    private Event spawn(Type type, int id, double start) {
        var objects = new ArrayList<AdventureRace.ObjectOnRoad>();
        Reward treasure = null;
        RoadChallenges.Works works = null;
        RoadChallenges.Crossing crossing = null;
        switch (type) {
            case STAR_RUSH -> {
                var pattern = STAR_LANES[random.nextInt(STAR_LANES.length)];
                boolean mirror = random.nextBoolean();
                int straightLane = random.nextInt(3);
                for (int i = 0; i < pattern.length; i++) {
                    int lane = pattern == STAR_LANES[4] ? straightLane : mirror ? 2 - pattern[i] : pattern[i];
                    objects.add(new AdventureRace.ObjectOnRoad(--objectId, lane, start + 45 + i * 58, STAR, id));
                }
            }
            case SPEED_ZONE -> objects.add(new AdventureRace.ObjectOnRoad(--objectId, random.nextInt(3), start + 28, SPEED_PAD, id));
            case TREASURE_ROAD -> {
                objects.add(new AdventureRace.ObjectOnRoad(--objectId, random.nextInt(3), start + 125, TREASURE, id));
                int roll = random.nextInt(100);
                treasure = roll < 50 ? Reward.STARS : roll < 80 ? Reward.FUEL : Reward.NITRO;
            }
            case ROADWORKS -> {
                works = RoadChallenges.Works.create(start, random, LEAD);
                if (works == null) return null;
                for (var section : works.sections()) {
                    for (int lane = 0; lane < 3; lane++) {
                        if (lane == section.clearLane()) continue;
                        objects.add(new AdventureRace.ObjectOnRoad(--objectId, lane, section.from(), WORK_BARRIER, id));
                        for (double distance = section.from() + 66; distance < section.to() - 29; distance += 88)
                            objects.add(new AdventureRace.ObjectOnRoad(--objectId, lane, distance, CONE, id));
                        objects.add(new AdventureRace.ObjectOnRoad(--objectId, lane, section.to(), WORK_BARRIER, id));
                    }
                }
            }
            case ANIMAL_CROSSING -> {
                var variants = RoadChallenges.Family.values();
                crossing = new RoadChallenges.Crossing(variants[random.nextInt(variants.length)], random.nextBoolean() ? 1 : -1,
                    start + 245, random.nextInt(3) == 0);
            }
        }
        return new Event(id, type, start, objects, treasure, works, crossing);
    }

    Contact contact(double distance, double lane, double fuel) {
        if (event == null || event.state != State.ACTIVE) return null;
        for (var iterator = event.objects.iterator(); iterator.hasNext();) {
            var object = iterator.next();
            double offset = distance - object.distance();
            boolean pad = object.kind() == SPEED_PAD;
            double lateralRadius = object.kind() == WORK_BARRIER ? AdventureRace.CAR_HALF_WIDTH + .30 : .46;
            if (Math.abs(lane - object.lane()) > lateralRadius || (pad ? offset < 0 || offset > PAD_LENGTH
                    : Math.abs(offset) > object.kind().radius)) continue;
            if (object.kind().obstacle()) {
                if (event.contacted.add(object.id())) return new Contact(object, null);
                continue;
            }
            iterator.remove();
            if (pad) event.usedPad = object;
            if (object.kind() != TREASURE) return new Contact(object, null);
            Reward reward = event.treasure == Reward.FUEL && fuel >= 100 ? Reward.STARS : event.treasure;
            event.opening = new Opening(object.id(), 0, reward);
            // Keep the chest in world space while its lid opens. The opening state disables further contact.
            event.openChest = object;
            return new Contact(object, reward);
        }
        return null;
    }

    void appendObjects(List<AdventureRace.ObjectOnRoad> nearby, double viewDistance) {
        if (event == null) return;
        for (var object : event.objects) {
            if (object.distance() <= viewDistance) nearby.add(object);
        }
        if (event.opening != null) nearby.add(event.openChest);
        if (event.usedPad != null) nearby.add(event.usedPad);
    }

    View view() {
        return event == null ? null : new View(event.id, event.type, event.start, event.end, event.state, event.opening,
            event.type == Type.SPEED_ZONE ? PAD_LENGTH : null, event.works, event.crossing == null ? null : event.crossing.view());
    }

    RoadChallenges.Crossing crossing() { return event == null ? null : event.crossing; }

    double workSpeed(double distance) {
        if (event == null || event.works == null) return 1;
        double edge = Math.clamp(Math.min(distance - event.start, event.end - distance) / 120, 0, 1);
        return 1 - .20 * edge * edge * (3 - 2 * edge);
    }

    void cancel() {
        if (event == null) return;
        event = null;
        cooldown = random.nextInt(6000, 10001);
    }
}
