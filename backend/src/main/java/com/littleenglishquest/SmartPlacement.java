package com.littleenglishquest;

import static com.littleenglishquest.SceneTemplate.Alignment.BOTTOM_CENTER;
import static com.littleenglishquest.SceneTemplateCompatibility.Match.*;
import static com.littleenglishquest.VocabularyClassification.Zone.WALL;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.SplittableRandom;

final class SmartPlacement {
    private static final int REFERENCE_WIDTH = 840;
    private static final int MIN_TOUCH = 64;
    private static final int MAX_OBJECTS = 12;
    private static final int MAX_STEPS = 12_000;
    private static final double EPSILON = 1e-9;

    enum RenderMode { FREE_OBJECT, ARCHITECTURAL_OBJECT, FRAMED_OBJECT }
    enum Fallback { CAPACITY, DECORATION_CONFLICT, NO_COMPATIBLE_SLOT, COLLISION_OR_CAPACITY, SEARCH_LIMIT }

    record ImageSize(int width, int height, int padX, int padY) {
        int visibleWidth() { return width - 2 * padX; }
        int visibleHeight() { return height - 2 * padY; }
    }
    record Item(String id, String vocabularyId, String word, String imageId, String asset, boolean lowResolution,
                ObjectImage.Status processingStatus, ImageSize originalSize, ImageSize renderSize,
                VocabularyClassification.Entry classification) {}
    record Placed(Item item, String zoneId, String slotId, String layerId, SceneTemplate.Alignment alignment,
                  RenderMode renderMode, SceneTemplate.Bounds bounds, SceneTemplate.Bounds visualBounds,
                  SceneTemplate.Bounds imageBounds, SceneTemplateCompatibility.Match reason) {}
    record Result(SceneTemplate.Display template, long seed, List<Placed> objects, Fallback fallback, String detail) {}
    private record Candidate(Placed placed, int zoneCapacity, int cost, long tieBreak) {}
    private record Option(Item item, List<Candidate> candidates) {}

    private SmartPlacement() {}

    static Result place(SceneTemplate template, List<Item> items, long seed) {
        if (items.size() < template.capacity().min() || items.size() > Math.min(MAX_OBJECTS, template.capacity().max()))
            return failure(template, seed, Fallback.CAPACITY, null);
        var ordered = items.stream().sorted(Comparator.comparing(Item::id)).toList();
        var restricted = template.zones().stream().filter(zone -> zone.semanticType() == WALL).toList();
        var options = new ArrayList<Option>();
        for (var item : ordered) {
            if (SceneTemplateCompatibility.conflictsWithDecoration(template, item.classification()))
                return failure(template, seed, Fallback.DECORATION_CONFLICT, item.word());
            var candidates = new ArrayList<Candidate>();
            for (var zone : template.zones()) {
                for (var slot : zone.slots()) {
                    var candidate = candidate(template, item, zone, slot, restricted, seed);
                    if (candidate != null) candidates.add(candidate);
                }
            }
            if (candidates.isEmpty()) return failure(template, seed, Fallback.NO_COMPATIBLE_SLOT, item.word());
            candidates.sort(Comparator.comparingInt(Candidate::cost).thenComparingLong(Candidate::tieBreak)
                .thenComparing(candidate -> candidate.placed().slotId()));
            options.add(new Option(item, candidates));
        }
        options.sort(Comparator.comparingInt((Option option) -> option.candidates().size())
            .thenComparing(option -> !option.item().classification().preferredZones().contains(WALL))
            .thenComparing(option -> option.item().classification().sizeHint(), Comparator.reverseOrder())
            .thenComparing(option -> option.item().id()));
        var search = new Search(options);
        search.visit(0, 0, new ArrayList<>());
        if (search.best == null)
            return failure(template, seed, search.steps >= MAX_STEPS ? Fallback.SEARCH_LIMIT : Fallback.COLLISION_OR_CAPACITY, null);
        return new Result(template.display(), seed, search.best.stream()
            .sorted(Comparator.comparing(placed -> placed.item().id())).toList(), null, null);
    }

    private static Result failure(SceneTemplate template, long seed, Fallback reason, String detail) {
        return new Result(template.display(), seed, List.of(), reason, detail);
    }

    private static Candidate candidate(SceneTemplate template, Item item, SceneTemplate.Zone zone, SceneTemplate.Slot slot,
                                       List<SceneTemplate.Zone> restricted, long seed) {
        var match = SceneTemplateCompatibility.slot(zone, slot, item.classification());
        boolean architectural = zone.semanticType() == WALL;
        if (match == INCOMPATIBLE || architectural && slot.canonicalWords().isEmpty()) return null;
        boolean framed = item.asset() == null;
        var mode = framed ? RenderMode.FRAMED_OBJECT : architectural ? RenderMode.ARCHITECTURAL_OBJECT : RenderMode.FREE_OBJECT;
        var alignment = slot.alignment();
        var limit = slot.bounds();
        var envelope = slot.interactionEnvelope() == null ? limit : slot.interactionEnvelope();
        double referenceHeight = REFERENCE_WIDTH / template.aspectRatio();
        double hitWidth = MIN_TOUCH / (double) REFERENCE_WIDTH;
        double hitHeight = MIN_TOUCH / referenceHeight;
        if (envelope.width() < hitWidth || envelope.height() < hitHeight) return null;

        var size = item.renderSize();
        if (size.visibleWidth() <= 0 || size.visibleHeight() <= 0) return null;
        double baseline = zone.surfaceY() == null ? limit.y() + limit.height() : zone.surfaceY();
        boolean onSurface = alignment == BOTTOM_CENTER;
        double availableHeight = onSurface ? Math.min(slot.maxHeight(), baseline - limit.y()) : slot.maxHeight();
        double maxWidthPx = slot.maxWidth() * REFERENCE_WIDTH;
        double maxHeightPx = availableHeight * referenceHeight;
        double frameRatio = clamp((double) size.width() / size.height(), .62, 2.15);
        double scale = Math.min(1.5, Math.min(maxWidthPx / size.visibleWidth(), maxHeightPx / size.visibleHeight()));
        double width = size.visibleWidth() * scale / REFERENCE_WIDTH;
        double height = size.visibleHeight() * scale / referenceHeight;
        if (framed) {
            double inset = slot.canonicalWords().isEmpty() ? .90 : .94;
            double frameHeight = Math.min(maxHeightPx, Math.min(maxWidthPx / frameRatio, size.height() * 1.5 / inset));
            width = frameHeight * frameRatio / REFERENCE_WIDTH;
            height = frameHeight / referenceHeight;
            scale = inset * Math.min(width * REFERENCE_WIDTH / size.width(), height * referenceHeight / size.height());
        }
        double longest = Math.max(size.visibleWidth(), size.visibleHeight()) * scale;
        double shortest = Math.min(size.visibleWidth(), size.visibleHeight()) * scale;
        int minimum = switch (item.classification().sizeHint()) {
            case SMALL -> 43;
            case MEDIUM -> 52;
            case LARGE -> 74;
        };
        if (longest < minimum || shortest < 6) return null;

        double centerX = limit.x() + limit.width() / 2;
        double y = onSurface ? baseline - height : limit.y() + (limit.height() - height) / 2;
        var visual = new SceneTemplate.Bounds(centerX - width / 2, y, width, height);
        if (!visual.valid() || !contains(limit, visual) || !contains(zone.bounds(), visual)) return null;
        var image = framed ? visual : new SceneTemplate.Bounds(visual.x() - size.padX() * scale / REFERENCE_WIDTH,
            visual.y() - size.padY() * scale / referenceHeight, size.width() * scale / REFERENCE_WIDTH, size.height() * scale / referenceHeight);
        if (!image.valid()) return null;

        hitWidth = Math.max(hitWidth, width);
        hitHeight = Math.max(hitHeight, height);
        if (envelope.width() + EPSILON < hitWidth || envelope.height() + EPSILON < hitHeight) return null;
        var hit = new SceneTemplate.Bounds(clamp(centerX - hitWidth / 2, envelope.x(), envelope.x() + envelope.width() - hitWidth),
            clamp(y + (height - hitHeight) / 2, envelope.y(), envelope.y() + envelope.height() - hitHeight), hitWidth, hitHeight);
        if (!hit.valid() || !contains(hit, visual) || restricted.stream().anyMatch(other -> !other.id().equals(zone.id())
                && (other.bounds().overlaps(visual) || other.bounds().overlaps(hit)))) return null;

        int preference = item.classification().preferredZones().indexOf(zone.semanticType());
        int cost = match == FALLBACK ? 100_000 : match == PREFERRED ? 100 : preference >= 0 ? 1_000 + 100 * preference : 2_000;
        if (!slot.canonicalWords().isEmpty()) cost -= 100;
        // Reward usable canvas space and penalize short alternatives more for small, thin objects.
        cost += (int) Math.max(0, (165 - longest) / 12) * 8;
        if (match == COMPATIBLE && item.classification().sizeHint() == VocabularyClassification.Size.SMALL) cost += 160;
        cost += Math.max(0, 25 - slot.priority());
        long tie = new SplittableRandom(seed ^ (31L * item.id().hashCode() + slot.id().hashCode())).nextLong();
        // Vary near-equal layouts without crossing the semantic cost tiers.
        cost += (int) (tie & 3);
        var placed = new Placed(item, zone.id(), slot.id(), slot.layerId(), alignment, mode, hit, visual, image, match);
        return new Candidate(placed, zone.capacity(), cost, tie);
    }

    private static boolean contains(SceneTemplate.Bounds outer, SceneTemplate.Bounds inner) {
        return inner.x() >= outer.x() - EPSILON && inner.y() >= outer.y() - EPSILON
            && inner.x() + inner.width() <= outer.x() + outer.width() + EPSILON
            && inner.y() + inner.height() <= outer.y() + outer.height() + EPSILON;
    }

    private static double clamp(double value, double min, double max) {
        return Math.max(min, Math.min(max, value));
    }

    private static int crowding(Placed a, Placed b) {
        var x = a.bounds();
        var y = b.bounds();
        double distance = Math.hypot(x.x() + x.width() / 2 - y.x() - y.width() / 2, x.y() + x.height() / 2 - y.y() - y.height() / 2);
        return (int) Math.max(0, (0.3 - distance) * 60);
    }

    private static final class Search {
        final List<Option> options;
        final int[] remainingCost;
        List<Placed> best;
        int steps;
        int bestCost = Integer.MAX_VALUE;

        Search(List<Option> options) {
            this.options = options;
            remainingCost = new int[options.size() + 1];
            for (int i = options.size() - 1; i >= 0; i--) {
                remainingCost[i] = remainingCost[i + 1] + options.get(i).candidates().getFirst().cost();
            }
        }

        void visit(int index, int cost, List<Placed> placed) {
            if (steps >= MAX_STEPS || cost + remainingCost[index] >= bestCost) return;
            steps++;
            if (index == options.size()) {
                best = List.copyOf(placed);
                bestCost = cost;
                return;
            }
            for (var candidate : options.get(index).candidates()) {
                if (steps >= MAX_STEPS) return;
                var next = candidate.placed();
                if (placed.stream().anyMatch(other -> other.slotId().equals(next.slotId())
                    || other.bounds().overlaps(next.bounds()) || other.visualBounds().overlaps(next.visualBounds()))) continue;
                if (placed.stream().filter(other -> other.zoneId().equals(next.zoneId())).count() >= candidate.zoneCapacity()) continue;
                int crowdingCost = placed.stream().mapToInt(other -> crowding(other, next)).sum();
                placed.add(next);
                visit(index + 1, cost + candidate.cost() + crowdingCost, placed);
                placed.removeLast();
            }
        }
    }
}
