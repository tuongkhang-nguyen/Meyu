package com.littleenglishquest;

import java.util.List;
import java.util.Random;

final class RoadChallenges {
    static final int WORK_LENGTH = 835;
    static final int CROSSING_LENGTH = 665;

    enum Pattern { LEFT_PASSAGE, RIGHT_PASSAGE, GENTLE_ZIGZAG }
    record Section(double from, double to, int clearLane) {}
    record Works(Pattern pattern, List<Section> sections) {
        static Works create(double start, Random random, double lead) {
            var pattern = Pattern.values()[random.nextInt(Pattern.values().length)];
            int side = random.nextBoolean() ? 0 : 2;
            var sections = switch (pattern) {
                case LEFT_PASSAGE -> List.of(new Section(start + 125, start + 719, 0));
                case RIGHT_PASSAGE -> List.of(new Section(start + 125, start + 719, 2));
                case GENTLE_ZIGZAG -> List.of(new Section(start + 125, start + 237, side),
                    new Section(start + 367, start + 477, 2 - side), new Section(start + 607, start + 719, side));
            };
            return safePath(sections, start - lead) ? new Works(pattern, sections) : null;
        }

        static boolean safePath(List<Section> sections, double approach) {
            if (sections.isEmpty()) return false;
            double previous = approach;
            int lane = -1;
            // The road projection is lane-relative, including through curves. Each corridor is one
            // lane wide, with clearance for the kart on either side of its center.
            double longitudinalClearance = 2 * AdventureRace.Item.WORK_BARRIER.radius;
            for (var section : sections) {
                if (section.clearLane() < 0 || section.clearLane() > 2 || section.to() <= section.from()) return false;
                int lateralMove = lane == -1 ? Math.max(section.clearLane(), 2 - section.clearLane())
                    : Math.abs(section.clearLane() - lane);
                double steeringSteps = Math.ceil(lateralMove / AdventureRace.LANE_STEP);
                double moveDistance = (steeringSteps + 1) * AdventureRace.MAX_DRIVE_SPEED * AdventureRace.STEP / 1000;
                if (section.from() - previous < longitudinalClearance + moveDistance) return false;
                if (AdventureRace.CAR_HALF_WIDTH + .30 >= 1 || AdventureRace.CAR_HALF_WIDTH >= .5) return false;
                previous = section.to();
                lane = section.clearLane();
            }
            return true;
        }
    }

    enum Family {
        DUCK(4350), SHEEP(4620), RABBIT(3600), COW(4650), CHICKEN(4000),
        PIG(4100), DEER(3750), HEDGEHOG(4600), GOOSE(4200), ELEPHANT(4700);

        final int crossingMs;
        Family(int crossingMs) { this.crossingMs = crossingMs; }
    }
    enum CrossingPhase { APPROACHING, BRAKING, WAITING, CROSSING, CLEARING, ACCELERATING, COMPLETED }
    record CrossingView(Family family, int direction, double position, double stop, CrossingPhase phase,
                        int elapsedMs, int durationMs, boolean steering, boolean stationPending, boolean officer) {}

    static final class Crossing {
        private static final int WAIT_MS = 250;
        private static final int CLEAR_MS = 200;
        private static final int ACCELERATE_MS = 1100;
        private static final double DECELERATION = 72;
        private static final double STOP_CLEARANCE = 66;
        private final Family family;
        private final int direction;
        private final double position;
        private final double stop;
        private final boolean officer;
        private CrossingPhase phase = CrossingPhase.APPROACHING;
        private double brakingFrom;
        private int elapsed;
        private int brakingMs;
        private boolean stationPending;

        Crossing(Family family, int direction, double position, boolean officer) {
            this.family = family;
            this.direction = direction;
            this.position = position;
            this.stop = position - STOP_CLEARANCE;
            this.officer = officer;
        }

        static double brakingDistance(double speed) { return speed * speed / (2 * DECELERATION); }

        double advance(int dt, double distance, double normalSpeed) {
            if (phase == CrossingPhase.APPROACHING && stop - distance <= brakingDistance(normalSpeed) + normalSpeed * dt / 1000) {
                brakingFrom = distance;
                brakingMs = Math.max(dt, (int) Math.ceil(2000 * (stop - distance) / normalSpeed));
                transition(CrossingPhase.BRAKING);
            }
            elapsed += dt;
            return switch (phase) {
                case BRAKING -> {
                    double t = Math.min(1, (double) elapsed / brakingMs);
                    if (t == 1) transition(CrossingPhase.WAITING);
                    yield brakingFrom + (stop - brakingFrom) * t * (2 - t);
                }
                case WAITING -> {
                    if (elapsed >= WAIT_MS) transition(CrossingPhase.CROSSING);
                    yield stop;
                }
                case CROSSING -> {
                    if (elapsed >= family.crossingMs) transition(CrossingPhase.CLEARING);
                    yield stop;
                }
                case CLEARING -> {
                    if (elapsed >= CLEAR_MS) transition(CrossingPhase.ACCELERATING);
                    yield stop;
                }
                case ACCELERATING -> {
                    double stepSpeed = speed(normalSpeed);
                    if (elapsed >= ACCELERATE_MS) transition(CrossingPhase.COMPLETED);
                    yield distance + stepSpeed * dt / 1000;
                }
                default -> distance + normalSpeed * dt / 1000;
            };
        }

        double speed(double normalSpeed) {
            return switch (phase) {
                case BRAKING -> 2000 * (stop - brakingFrom) / brakingMs * (1 - (double) elapsed / brakingMs);
                case WAITING, CROSSING, CLEARING -> 0;
                case ACCELERATING -> {
                    double progress = Math.min(1, (double) elapsed / ACCELERATE_MS);
                    yield normalSpeed * progress * progress * (3 - 2 * progress);
                }
                default -> normalSpeed;
            };
        }

        boolean steering() {
            return phase != CrossingPhase.WAITING && phase != CrossingPhase.CROSSING && phase != CrossingPhase.CLEARING;
        }

        boolean deferStation() {
            if (phase != CrossingPhase.CROSSING && phase != CrossingPhase.CLEARING) return false;
            stationPending = true;
            return true;
        }

        boolean stationPending() { return stationPending; }
        boolean stationReady() { return stationPending && steering(); }

        CrossingView view() {
            int duration = switch (phase) {
                case BRAKING -> brakingMs;
                case WAITING -> WAIT_MS;
                case CROSSING -> family.crossingMs;
                case CLEARING -> CLEAR_MS;
                case ACCELERATING -> ACCELERATE_MS;
                default -> 0;
            };
            return new CrossingView(family, direction, position, stop, phase, duration == 0 ? 0 : elapsed, duration,
                steering(), stationPending, officer);
        }

        private void transition(CrossingPhase next) {
            phase = next;
            elapsed = 0;
        }
    }
}
