package com.littleenglishquest;

import static com.littleenglishquest.SceneTemplateCompatibility.Match.*;
import static org.junit.jupiter.api.Assertions.*;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class SceneTemplateTest {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String DEFAULT = JSON.readTree(resource("/scene-templates.json")).path("templates").get(0).toString();
    private static final String CLASSROOM = resource("/classroom-template.json");
    private static final String MAGIC = "magic-playground";

    @Test
    void resolvesVersionsAndFallsBackForUnknownOrDevelopmentTemplates() {
        var registry = registry(DEFAULT, CLASSROOM, "{"
            + "\"id\":\"trial-room\",\"name\":\"Trial\",\"version\":1,\"aspectRatio\":1,"
            + "\"status\":\"DEVELOPMENT\",\"capacity\":{\"min\":0,\"max\":0},\"fallbackId\":\"classroom\"}");
        assertTrue(registry.rejected().isEmpty(), registry.rejected().toString());
        assertEquals(MAGIC, registry.defaultTemplate().id());
        assertEquals(List.of(MAGIC), registry.available().stream().map(SceneTemplate::id).toList());
        assertEquals(registry.defaultTemplate(), SceneTemplateRegistry.builtIn().defaultTemplate());
        assertEquals(registry.defaultTemplate(), registry.find(MAGIC, 1).orElseThrow());
        assertTrue(registry.find(MAGIC, 4).isEmpty());
        assertTrue(registry.contains("classroom"));
        assertFalse(registry.find("classroom").orElseThrow().available());
        assertFalse(registry.contains("missing"));
        for (String id : List.of(MAGIC, "classroom", "trial-room", "missing"))
            assertEquals(registry.defaultTemplate(), registry.resolve(id, 4));
        assertEquals(registry.defaultTemplate(), registry.resolve(null, null));
    }

    @Test
    void rejectsBadExtensionsWhileKeepingTheDefaultAvailable() {
        for (var bad : List.of(
                CLASSROOM.replace("\"version\": 1", "\"version\": 0"),
                CLASSROOM.replace("\"version\": 1", "\"version\": 1.5"),
                CLASSROOM.replace("\"aspectRatio\": 1.6", "\"aspectRatio\": -1"),
                CLASSROOM.replace("\"status\": \"DEVELOPMENT\"", "\"status\": \"AVAILABLE\""),
                CLASSROOM.replace("\"desk-right\"", "\"desk-left\""),
                CLASSROOM.replace("\"id\": \"window\"", "\"id\": \"door\""),
                CLASSROOM.replace("\"zoneId\": \"wall\"", "\"zoneId\": \"missing\""),
                CLASSROOM.replace("\"y\": 0.75", "\"y\": 1.5"),
                CLASSROOM.replace("\"y\": 0.5, \"width\": 0.125", "\"y\": 0.25, \"width\": 0.125"),
                CLASSROOM.replace("\"layerId\": \"objects\"", "\"layerId\": \"missing\""),
                CLASSROOM.replace("\"capacity\": 2", "\"capacity\": 0").replace("\"max\": 9", "\"max\": 10"),
                CLASSROOM.replace("\"capacity\": 2", "\"capacity\": 3"),
                CLASSROOM.replace("\"capacity\": 2", "\"capacity\": -1"),
                CLASSROOM.replace("\"SCHOOL_SUPPLIES\"", "\"UNKNOWN_CATEGORY\""),
                CLASSROOM.replace("\"semanticType\": \"WALL\"", "\"semanticType\": \"UNKNOWN_ZONE\""),
                CLASSROOM.replace("\"fallbackId\": \"magic-playground\"", "\"fallbackId\": \"missing\""))) {
            var registry = registry(DEFAULT, bad);
            assertFalse(registry.contains("classroom"), bad);
            assertTrue(registry.rejected().containsKey("classroom"), bad);
            assertEquals(MAGIC, registry.resolve("classroom", 1).id());
        }
        assertEquals("Duplicate template ID", registry(DEFAULT, CLASSROOM, CLASSROOM).rejected().get("classroom"));
        var loop = CLASSROOM.replace("\"fallbackId\": \"magic-playground\"", "\"fallbackId\": \"other-classroom\"");
        var other = CLASSROOM.replace("\"id\": \"classroom\"", "\"id\": \"other-classroom\"")
            .replace("\"fallbackId\": \"magic-playground\"", "\"fallbackId\": \"classroom\"");
        assertEquals(Map.of("classroom", "Fallback cycle", "other-classroom", "Fallback cycle"), registry(DEFAULT, loop, other).rejected());
        assertTrue(assertThrows(IllegalArgumentException.class, () -> registry(DEFAULT, DEFAULT)).getMessage().contains("Duplicate template ID"));
        assertTrue(assertThrows(IllegalArgumentException.class, () -> registry(CLASSROOM)).getMessage().contains("Invalid default scene template"));
    }

    @Test
    void matchesZonesAndSlotsByCanonicalIdentityCategoryAndSize() {
        var classroom = registry(DEFAULT, CLASSROOM).find("classroom").orElseThrow();
        var vocabulary = VocabularyClassification.classify(new VocabularyClassification.Input(
            List.of("pencil", "book", "bag", "doors", "window", "bookcase", "wugwort", "bird").stream()
                .map(word -> new VocabularyClassification.Term(word, word, "")).toList(), List.of("School things"), null)).entries();
        var pencil = vocabulary.get(0);
        var book = vocabulary.get(1);
        var bag = vocabulary.get(2);
        var door = vocabulary.get(3);
        var desk = zone(classroom, "desk-left");
        var wall = zone(classroom, "wall");
        var floor = zone(classroom, "floor");
        var display = zone(classroom, "display");
        assertEquals(2, classroom.zones().stream().filter(zone -> zone.semanticType() == VocabularyClassification.Zone.DESK).count());
        assertEquals(PREFERRED, SceneTemplateCompatibility.zone(desk, pencil));
        assertEquals(COMPATIBLE, SceneTemplateCompatibility.zone(zone(classroom, "shelf"), book));
        assertEquals(PREFERRED, SceneTemplateCompatibility.zone(floor, bag));
        assertEquals(FALLBACK, SceneTemplateCompatibility.zone(display, pencil));
        assertEquals(INCOMPATIBLE, SceneTemplateCompatibility.zone(new SceneTemplate.Zone("road", VocabularyClassification.Zone.ROAD,
            display.bounds(), Set.of(), 1, List.of(), display.layerId()), pencil));
        assertEquals(PREFERRED, SceneTemplateCompatibility.slot(wall, wall.slots().getFirst(), door));
        assertEquals(INCOMPATIBLE, SceneTemplateCompatibility.slot(wall, wall.slots().get(1), door));
        assertEquals(PREFERRED, SceneTemplateCompatibility.slot(floor, floor.slots().getFirst(), vocabulary.get(5)));
        assertEquals(INCOMPATIBLE, SceneTemplateCompatibility.slot(desk, desk.slots().getFirst(), book));
        assertEquals(INCOMPATIBLE, SceneTemplateCompatibility.slot(desk, desk.slots().getFirst(), vocabulary.get(7)));
        assertEquals(FALLBACK, SceneTemplateCompatibility.zone(display, vocabulary.get(6)));
        assertEquals(INCOMPATIBLE, SceneTemplateCompatibility.template(classroom, VocabularyClassification.Topic.SCHOOL, pencil));
        assertEquals(FALLBACK, SceneTemplateCompatibility.template(SceneTemplateRegistry.builtIn().defaultTemplate(), null, vocabulary.get(6)));
    }

    @Test
    void legacySnapshotUsesDefaultAndDisplayDoesNotExposePlanningData() {
        var old = JSON.readValue("{\"id\":\"00000000-0000-0000-0000-000000000001\",\"seed\":25,"
            + "\"requestedCount\":4,\"rowCount\":1,\"objects\":[]}", FindObjects.Scene.class);
        assertEquals(MAGIC, old.template().id());
        assertEquals(25, old.seed());
        assertEquals(old, JSON.readValue(JSON.writeValueAsString(old), FindObjects.Scene.class));
        assertEquals(JSON.readTree("{\"id\":\"magic-playground\",\"version\":1,\"renderer\":\"MAGIC_PLAYGROUND\"}"),
            JSON.valueToTree(old).path("template"));
    }

    @Test
    void classroomBlueprintIsPlayableAndHasNonOverlappingSlots() {
        var registry = SceneTemplateRegistry.builtIn();
        assertTrue(registry.rejected().isEmpty(), registry.rejected().toString());
        var classroom = registry.find("classroom", 3).orElseThrow();
        assertEquals(SceneTemplate.Status.AVAILABLE, classroom.status());
        assertEquals(SceneTemplate.Renderer.CLASSROOM, classroom.renderer());
        assertEquals(1.6, classroom.aspectRatio());
        assertEquals("/art/classroom/classroom.svg", classroom.backgroundRef());
        assertEquals(10, classroom.zones().size());
        var slots = classroom.zones().stream().flatMap(zone -> zone.slots().stream()).toList();
        assertEquals(12, slots.size());
        assertEquals(slots.size(), classroom.capacity().max());
        for (int i = 0; i < slots.size(); i++) {
            var a = slots.get(i).bounds();
            for (int j = 0; j < i; j++) {
                var b = slots.get(j).bounds();
                assertTrue(a.x() + a.width() <= b.x() || b.x() + b.width() <= a.x()
                    || a.y() + a.height() <= b.y() || b.y() + b.height() <= a.y(), slots.get(i).id() + " overlaps " + slots.get(j).id());
            }
        }
        assertEquals(Set.of("door"), zone(classroom, "door-bay").slots().getFirst().canonicalWords());
        assertEquals(Set.of("window"), zone(classroom, "window-bay").slots().getFirst().canonicalWords());
        assertEquals(Set.of("bookcase"), zone(classroom, "bookcase-bay").slots().getFirst().canonicalWords());
        var desks = VocabularyClassification.classify(new VocabularyClassification.Input(
            List.of(new VocabularyClassification.Term("desk", "desks", "")), List.of(), null)).entries().getFirst();
        assertTrue(SceneTemplateCompatibility.conflictsWithDecoration(classroom, desks));
        assertEquals(Set.of(MAGIC, "classroom", "playroom", "kitchen", "bedroom"),
            Set.copyOf(registry.available().stream().map(SceneTemplate::id).toList()));
        assertEquals("classroom", registry.resolve("classroom", 3).id());
        assertEquals(MAGIC, registry.resolve("classroom", 2).id());
        var unavailable = registry(DEFAULT, JSON.writeValueAsString(classroom).replace("AVAILABLE", "DEVELOPMENT"));
        assertEquals(MAGIC, unavailable.resolve("classroom", 3).id());
    }

    private static SceneTemplate.Zone zone(SceneTemplate template, String id) {
        return template.zones().stream().filter(zone -> zone.id().equals(id)).findFirst().orElseThrow();
    }

    private static SceneTemplateRegistry registry(String... definitions) {
        var json = "{\"defaultId\":\"magic-playground\",\"templates\":[" + String.join(",", definitions) + "]}";
        return SceneTemplateRegistry.read(new ByteArrayInputStream(json.getBytes(StandardCharsets.UTF_8)));
    }

    private static String resource(String path) {
        try (var stream = SceneTemplateTest.class.getResourceAsStream(path)) {
            assertNotNull(stream, path);
            return new String(stream.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException error) {
            throw new AssertionError(error);
        }
    }
}
