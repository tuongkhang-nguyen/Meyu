package com.littleenglishquest;

import static com.littleenglishquest.SmartPlacement.Fallback.*;
import static org.junit.jupiter.api.Assertions.*;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class SmartPlacementTest {
    private final SceneTemplate classroom = SceneTemplateRegistry.builtIn().find("classroom").orElseThrow();

    @Test
    void schoolThingsUseAllTenRealSlotsWithSurfaceContactAndSafeHitAreas() {
        var items = school();
        var result = SmartPlacement.place(classroom, items, 42);
        assertNull(result.fallback(), () -> result.fallback() + " " + result.detail());
        assertEquals(10, result.objects().size());
        assertEquals(Set.copyOf(items), result.objects().stream().map(SmartPlacement.Placed::item).collect(Collectors.toSet()));
        for (var word : List.of("pencil", "pen", "ruler", "rubber"))
            assertTrue(find(result, word).zoneId().startsWith("desk"), () -> word + ": " + find(result, word).zoneId());
        for (var word : List.of("book", "folder"))
            assertTrue(find(result, word).zoneId().matches("(desk|shelf)-.*"));
        assertTrue(find(result, "bag").zoneId().startsWith("floor"));
        assertEquals("door-bay", find(result, "door").zoneId());
        assertEquals("window-bay", find(result, "window").zoneId());
        assertEquals("bookcase-bay", find(result, "bookcase").zoneId());
        assertEquals(SmartPlacement.RenderMode.ARCHITECTURAL_OBJECT, find(result, "window").renderMode());
        assertEquals(SmartPlacement.RenderMode.FRAMED_OBJECT, find(result, "folder").renderMode());
        assertFalse(result.objects().stream().anyMatch(placed -> placed.zoneId().equals("display")));
        var slots = new HashSet<String>();
        for (var placed : result.objects()) {
            assertTrue(slots.add(placed.slotId()));
            assertTrue(placed.bounds().valid() && placed.visualBounds().valid() && placed.imageBounds().valid());
            assertTrue(placed.bounds().width() * 840 + 1e-6 >= 64);
            assertTrue(placed.bounds().height() * 525 + 1e-6 >= 64);
            var zone = classroom.zones().stream().filter(candidate -> candidate.id().equals(placed.zoneId())).findFirst().orElseThrow();
            if (zone.surfaceY() != null)
                assertEquals(zone.surfaceY(), placed.visualBounds().y() + placed.visualBounds().height(), 1e-9);
            assertTrue(result.objects().stream().filter(other -> other != placed).noneMatch(
                other -> other.bounds().overlaps(placed.bounds()) || other.visualBounds().overlaps(placed.visualBounds())));
        }
    }

    @Test
    void usesGeneralDisplayForUnknownAndFramesOpaqueArchitectureInItsOwnBay() {
        var pencil = item("pencil", 180, 28, true);
        var unknown = item("unlisted word", 160, 120, false);
        var abstractWord = item("idea", 160, 120, false);
        var opaqueDoor = item("door", 115, 250, false);
        assertEquals("display", find(SmartPlacement.place(classroom, List.of(pencil, unknown), 3), "unlisted word").zoneId());
        var framedDoor = find(SmartPlacement.place(classroom, List.of(pencil, opaqueDoor), 3), "door");
        assertEquals("door-bay", framedDoor.zoneId());
        assertEquals(SceneTemplate.Alignment.BOTTOM_CENTER, framedDoor.alignment());
        assertEquals(.558, framedDoor.visualBounds().y() + framedDoor.visualBounds().height(), 1e-9);
        assertEquals(SmartPlacement.RenderMode.FRAMED_OBJECT, framedDoor.renderMode());
        var framedBookcase = find(SmartPlacement.place(classroom, List.of(pencil, item("bookcase", 140, 145, false)), 3), "bookcase");
        assertEquals("bookcase-bay", framedBookcase.zoneId());
        assertEquals(.894, framedBookcase.visualBounds().y() + framedBookcase.visualBounds().height(), 1e-9);
        var windows = SmartPlacement.place(classroom, List.of(item("window", 150, 120, false),
            item("windows", 150, 120, true), unknown), 3);
        assertEquals(COLLISION_OR_CAPACITY, windows.fallback());
        var mixed = SmartPlacement.place(classroom, List.of(pencil, unknown, abstractWord), 3);
        assertEquals(COLLISION_OR_CAPACITY, mixed.fallback());
        assertTrue(mixed.objects().isEmpty());
        assertEquals(DECORATION_CONFLICT, SmartPlacement.place(classroom, List.of(pencil, item("desks", 160, 120, true)), 7).fallback());
        var thin = SmartPlacement.place(classroom, List.of(pencil, item("window", 2000, 8, false)), 9);
        assertEquals(NO_COMPATIBLE_SLOT, thin.fallback());
        assertEquals("window", thin.detail());
    }

    @Test
    void liveSceneGroupingCoversAllTargetsAndFullBlueprintCanPlaceTwelveWithCompatibleAssets() {
        var groups = FindObjects.sceneGroups(10, 6);
        assertEquals(List.of(0, 1, 2, 3, 4, 5), groups.getFirst().objects());
        assertEquals(List.of(5, 6, 7, 8, 9, 0), groups.getLast().objects());
        assertEquals(10, FindObjects.sceneGroups(10, 12).getFirst().objects().size());
        var items = new java.util.ArrayList<>(school());
        items.add(item("chair", 130, 150, true));
        items.add(item("idea", 160, 120, false));
        var result = SmartPlacement.place(classroom, items, 42);
        assertNull(result.fallback(), () -> result.fallback() + " " + result.detail());
        assertEquals(12, result.objects().size());
        assertEquals(1, result.objects().stream().filter(placed -> placed.zoneId().equals("display")).count());
    }

    @Test
    void placementIsStableAcrossInputOrderAndSeedOnlyVariesEquivalentSlots() {
        var items = school();
        assertEquals(SmartPlacement.place(classroom, items, 42), SmartPlacement.place(classroom, items.reversed(), 42));
        var pencil = item("pencil", 180, 28, true);
        var pen = item("pen", 180, 28, true);
        var layouts = new HashSet<List<String>>();
        for (int seed = 0; seed < 24; seed++) {
            var result = SmartPlacement.place(classroom, List.of(pencil, pen), seed);
            assertNull(result.fallback());
            assertTrue(result.objects().stream().allMatch(placed -> placed.zoneId().startsWith("desk")));
            layouts.add(result.objects().stream().map(SmartPlacement.Placed::slotId).toList());
        }
        assertTrue(layouts.size() > 1);
    }

    @Test
    void differentSlotsFailOnOverlappingHitAreasAndRejectBoundsOutsideSceneOrSurface() {
        var one = item("pencil", 30, 80, true);
        var two = item("pen", 30, 80, true);
        var bounds = new SceneTemplate.Bounds(.1, .1, .8, .7);
        var same = new SceneTemplate.Bounds(.25, .2, .12, .2);
        var nearby = new SceneTemplate.Bounds(.302, .2, .12, .2);
        var result = SmartPlacement.place(twoSlotTemplate(bounds, same, nearby, .4), List.of(one, two), 5);
        assertEquals(COLLISION_OR_CAPACITY, result.fallback());
        var sameVisual = SmartPlacement.place(twoSlotTemplate(bounds, same, same, .4), List.of(one, two), 5);
        assertEquals(COLLISION_OR_CAPACITY, sameVisual.fallback());
        var outside = new SceneTemplate.Bounds(.92, .2, .12, .2);
        assertEquals(COLLISION_OR_CAPACITY,
            SmartPlacement.place(twoSlotTemplate(bounds, same, outside, .4), List.of(one, two), 5).fallback());
        assertEquals(NO_COMPATIBLE_SLOT,
            SmartPlacement.place(twoSlotTemplate(bounds, same, nearby, .49), List.of(one, two), 5).fallback());
    }

    private SceneTemplate twoSlotTemplate(SceneTemplate.Bounds bounds, SceneTemplate.Bounds a, SceneTemplate.Bounds b, double baseline) {
        var zone = new SceneTemplate.Zone("desk", VocabularyClassification.Zone.DESK, bounds, Set.of(), 2,
            List.of(slot("one", a), slot("two", b)), "objects", baseline);
        return new SceneTemplate("test", 1, "Test", SceneTemplate.Status.DEVELOPMENT, 1.6, SceneTemplate.Renderer.CLASSROOM,
            classroom.backgroundRef(), Set.of(), Set.of(), Set.of(), List.of(zone), classroom.layers(),
            new SceneTemplate.Capacity(2, 2), classroom.fallbackId());
    }

    private static SceneTemplate.Slot slot(String id, SceneTemplate.Bounds bounds) {
        return new SceneTemplate.Slot(id, "desk", bounds, bounds.width(), bounds.height(), SceneTemplate.Alignment.BOTTOM_CENTER,
            Set.of(), Set.of(), Set.of(), "objects", 0, null);
    }

    private static List<SmartPlacement.Item> school() {
        return List.of(item("bag", 145, 160, true), item("book", 128, 148, true), item("bookcase", 110, 170, true),
            item("pencil", 225, 38, true), item("rubber", 105, 74, true), item("window", 156, 133, true),
            item("ruler", 230, 32, true), item("door", 125, 255, true), item("folder", 200, 125, false), item("pen", 35, 200, true));
    }

    private static SmartPlacement.Item item(String word, int width, int height, boolean transparent) {
        var classification = VocabularyClassification.classify(new VocabularyClassification.Input(
            List.of(new VocabularyClassification.Term(word, word, "")), List.of("School things"), "School")).entries().getFirst();
        var size = new SmartPlacement.ImageSize(width, height, transparent ? 2 : 0, transparent ? 2 : 0);
        return new SmartPlacement.Item(word, word, word, word, transparent ? word : null, false,
            transparent ? ObjectImage.Status.ORIGINAL_TRANSPARENT : ObjectImage.Status.FALLBACK, size, size, classification);
    }

    private static SmartPlacement.Placed find(SmartPlacement.Result result, String word) {
        return result.objects().stream().filter(placed -> placed.item().word().equals(word)).findFirst().orElseThrow();
    }
}
