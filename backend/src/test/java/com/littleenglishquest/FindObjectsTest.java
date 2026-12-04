package com.littleenglishquest;

import static org.junit.jupiter.api.Assertions.*;

import java.awt.image.BufferedImage;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class FindObjectsTest {
    @Test
    void quickMagicOverridePreservesTheChoiceAndBypassesManualFallbackConfirmation() {
        var words = List.of("book", "pen", "door", "bag");
        for (var environment : List.of(FindObjects.Environment.AUTO, FindObjects.Environment.BEDROOM, FindObjects.Environment.KITCHEN)) {
            var game = deck("School things", words, 4, environment, false, null);
            var override = new FindObjects.Settings(4, FindObjects.Mode.READING, false, FindObjects.RevealMode.TEACHER_CONTROLLED,
                environment, 13, false, null, true);
            var preview = FindSceneResolver.prepare(game.withFindSettings(override), true);
            assertNull(preview.fallback());
            var confirmed = new FindObjects.Settings(4, override.mode(), false, override.revealMode(),
                environment, 13, false, preview.proof(), true);
            var roomDeck = game.withFindSettings(confirmed);
            assertEquals(environment, roomDeck.findSettings().environment());
            assertEquals(override.mode(), roomDeck.findSettings().mode());
            assertEquals(override.revealMode(), roomDeck.findSettings().revealMode());
            var live = FindSceneResolver.prepare(roomDeck, false);
            assertEquals("magic-playground", live.scenes().getFirst().template().id());
            assertEquals(game.cards().stream().map(card -> card.picture().value()).collect(java.util.stream.Collectors.toSet()),
                live.scenes().getFirst().objects().stream().map(FindObjects.ObjectView::imageId).collect(java.util.stream.Collectors.toSet()));
            var restored = FindSceneResolver.prepare(game, true);
            if (environment == FindObjects.Environment.AUTO) assertEquals("classroom", restored.scenes().getFirst().template().id());
            else assertNotNull(restored.fallback());
        }
    }

    @ParameterizedTest
    @CsvSource({
        "PLAYROOM, My toys, 'ball;doll;teddy;toy car;robot;kite', 'puppet;toy train;puzzle;yo-yo;vase;lamp', 8",
        "KITCHEN, Food and drinks, 'apple;banana;orange;milk;bread;cup;plate;spoon', 'bowl;cake;bin;wugwort', 7",
        "BEDROOM, Clothes, 'shirt;dress;trousers;shoes;hat;pillow;blanket;bag', 'clock;chair;lamp;teddy', 7"
    })
    void indoorTemplatesSelectAutomaticallyAndPlaceCompleteScenes(FindObjects.Environment environment, String title,
                                                                  String terms, String extraTerms, int zones) {
        var template = SceneTemplateRegistry.builtIn().find(environment.templateId()).orElseThrow();
        assertTrue(template.available());
        assertEquals(zones, template.zones().size());
        var slots = template.zones().stream().flatMap(zone -> zone.slots().stream()).toList();
        assertEquals(12, slots.size());
        for (int i = 0; i < slots.size(); i++) for (int j = 0; j < i; j++)
            assertFalse(slots.get(i).bounds().overlaps(slots.get(j).bounds()));
        var words = List.of(terms.split(";"));
        for (int count : List.of(4, 6, 8, 12)) {
            var game = deck(title, words, count, FindObjects.Environment.AUTO, false, null);
            var preview = FindSceneResolver.prepare(game, true);
            assertNull(preview.fallback(), () -> title + ": " + preview.fallback());
            var live = FindSceneResolver.prepare(game.withFindSettings(settings(count, environment, false, preview.proof())), false);
            assertEquals(preview.proof(), live.proof());
            assertEquals(words.size(), live.questions().size());
            for (var scene : live.scenes()) {
                assertEquals(template.id(), scene.template().id());
                assertEquals(Math.min(count, words.size()), scene.objects().size());
                var used = new java.util.HashSet<String>();
                for (var object : scene.objects()) {
                    assertTrue(object.bounds().valid() && object.visualBounds().valid() && object.imageBounds().valid());
                    assertTrue(used.add(object.imageId()));
                    assertTrue(object.bounds().width() * 840 + 1e-6 >= 64);
                    assertTrue(object.bounds().height() * 525 + 1e-6 >= 64);
                    assertTrue(scene.objects().stream().filter(other -> other != object).noneMatch(other -> object.bounds().overlaps(other.bounds())));
                }
            }
        }
        var full = new ArrayList<>(words);
        full.addAll(List.of(extraTerms.split(";")));
        var fullPlan = FindSceneResolver.prepare(deck(title, full, 12, environment, false, null), false);
        assertEquals(12, fullPlan.scenes().getFirst().objects().size());
        assertEquals(template.id(), fullPlan.scenes().getFirst().template().id());
    }

    @Test
    void indoorManualFallbackPreservesEveryTargetWhenFurnitureConflictsOrSpaceRunsOut() {
        for (var words : List.of(List.of("shirt", "dress", "bed", "wardrobe"),
            List.of("shirt", "dress", "wugwort", "unlisted thing"))) {
            var game = deck("Clothes", words, 4, FindObjects.Environment.BEDROOM, false, null);
            var preview = FindSceneResolver.prepare(game, true);
            assertNotNull(preview.fallback());
            assertEquals("magic-playground", preview.scenes().getFirst().template().id());
            assertEquals(words.size(), preview.questions().size());
            assertEquals(words.size(), preview.scenes().getFirst().objects().size());
            assertEquals("FIND_SCENE_CONFIRM_FALLBACK", assertThrows(RoomError.class, () -> FindSceneResolver.prepare(game, false)).code);
            assertEquals(preview.proof(), FindSceneResolver.prepare(
                game.withFindSettings(settings(4, FindObjects.Environment.BEDROOM, true, preview.proof())), false).proof());
        }
    }
    @Test
    void resolvesAllScenesBeforePlayAndKeepsTargetsAndStableGeometry() {
        var words = List.of("bag", "book", "bookcase", "pencil", "rubber", "window", "ruler", "door", "folder", "pen");
        for (int count : List.of(4, 6, 8, 12)) {
            var deck = deck("School things", words, count, FindObjects.Environment.AUTO, false, null);
            var preview = FindSceneResolver.prepare(deck, true);
            assertNull(preview.fallback());
            assertEquals(10, preview.questions().size());
            var live = FindSceneResolver.prepare(deck.withFindSettings(settings(count, FindObjects.Environment.AUTO, false, preview.proof())), false);
            assertEquals(preview.proof(), live.proof());
            for (int i = 0; i < words.size(); i++) {
                var question = live.questions().get(i);
                var scene = question.scene();
                assertEquals("classroom", scene.template().id());
                assertEquals(Math.min(count, 10), scene.objects().size());
                var target = scene.objects().stream().filter(object -> object.id().equals(question.target())).findFirst().orElseThrow();
                assertEquals(deck.cards().get(i).picture().value(), target.imageId());
                var json = tools.jackson.databind.json.JsonMapper.builder().build().writeValueAsString(scene);
                for (var privateField : List.of("slotId", "zoneId", "category", "reason", "word", "target"))
                    assertFalse(json.contains("\"" + privateField + "\""), privateField);
            }
            assertNotEquals(preview.scenes().getFirst().id(), live.scenes().getFirst().id());
        }
        var full = new ArrayList<>(words);
        full.addAll(List.of("chair", "wugwort"));
        var fullPlan = FindSceneResolver.prepare(deck("School things", full, 12, FindObjects.Environment.CLASSROOM, false, null), false);
        assertNull(fullPlan.fallback());
        assertEquals(12, fullPlan.scenes().getFirst().objects().size());
    }

    @Test
    void manualFallbackRequiresConsentAndReviewCannotOverrideServerPlan() {
        var mixed = List.of("book", "pen", "nose", "arm", "bag", "chair", "door");
        var auto = FindSceneResolver.prepare(deck("Mixed", mixed, 4, FindObjects.Environment.AUTO, false, null), false);
        assertNotNull(auto.fallback());
        assertTrue(auto.scenes().stream().allMatch(scene -> scene.template().id().equals("magic-playground")));
        var schoolWithConflict = List.of("book", "pen", "bag", "door", "desk");
        var manual = deck("School things", schoolWithConflict, 4, FindObjects.Environment.CLASSROOM, false, null);
        var preview = FindSceneResolver.prepare(manual, true);
        assertEquals("DECORATION_CONFLICT", preview.fallback());
        assertEquals("FIND_SCENE_CONFIRM_FALLBACK", assertThrows(RoomError.class, () -> FindSceneResolver.prepare(manual, false)).code);
        var approved = manual.withFindSettings(settings(4, FindObjects.Environment.CLASSROOM, true, preview.proof()));
        assertEquals(schoolWithConflict.size(), FindSceneResolver.prepare(approved, false).questions().size());
        var changed = approved.withFindSettings(settings(4, FindObjects.Environment.CLASSROOM, true, "different-proof"));
        assertEquals("FIND_SCENE_CHANGED", assertThrows(RoomError.class, () -> FindSceneResolver.prepare(changed, false)).code);
        var body = deck("My body", List.of("nose", "arm", "leg", "hand"), 4, FindObjects.Environment.AUTO, false, null);
        assertEquals("magic-playground", FindSceneResolver.prepare(body, false).scenes().getFirst().template().id());
        var legacy = manual.withFindSettings(new FindObjects.Settings(4, null, true, null));
        assertNull(FindSceneResolver.prepare(legacy, false).fallback());
        assertEquals("magic-playground", FindSceneResolver.prepare(legacy, false).scenes().getFirst().template().id());
    }

    @Test
    void displayedObjectOrderDoesNotFollowQuestionOrder() {
        for (var environment : List.of(FindObjects.Environment.MAGIC_PLAYGROUND, FindObjects.Environment.CLASSROOM)) {
            var game = deck("School things", List.of("book", "pen", "door", "bag"), 4, environment, false, null);
            var reversed = GameDeck.build(GameDeck.Mode.FIND_OBJECTS, 2, game.cards().reversed(), false)
                .withVocabulary(game.vocabulary()).withMysteryImages(game.mysteryImages()).withObjectImages(game.objectImages())
                .withFindSettings(game.findSettings());
            var original = FindSceneResolver.prepare(game, false).scenes().getFirst();
            var reordered = FindSceneResolver.prepare(reversed, false).scenes().getFirst();
            assertEquals(original.template(), reordered.template());
            assertEquals(original.objects().stream().map(object -> Map.entry(object.imageId(), object.bounds())).toList(),
                reordered.objects().stream().map(object -> Map.entry(object.imageId(), object.bounds())).toList());
        }
    }

    private static FindObjects.Settings settings(int count, FindObjects.Environment environment, boolean fallback, String proof) {
        return new FindObjects.Settings(count, null, true, null, environment, 13, fallback, proof);
    }

    private static GameDeck deck(String name, List<String> words, int count, FindObjects.Environment environment, boolean fallback, String proof) {
        var images = new HashMap<String, MysteryImage.Analysis>();
        var assets = new HashMap<String, FindObjects.PreparedAsset>();
        var analysis = MysteryImage.inspect(new BufferedImage(180, 160, BufferedImage.TYPE_INT_RGB));
        var cards = words.stream().map(word -> {
            var image = UUID.randomUUID().toString();
            images.put(image, analysis);
            boolean thin = List.of("pen", "pencil", "ruler").contains(word);
            assets.put(image, new FindObjects.PreparedAsset("asset-" + word,
                new SmartPlacement.ImageSize(thin ? 210 : 155, thin ? 34 : 143, 3, 3)));
            return new Lesson.Card(word, "", new Lesson.Picture(Lesson.PictureKind.UPLOAD, image), "");
        }).toList();
        var input = VocabularyClassification.lesson(new Lesson.Draft(name, "", cards));
        return GameDeck.build(GameDeck.Mode.FIND_OBJECTS, 2, cards, false).withVocabulary(
            new VocabularyClassification.Preparation(input, VocabularyClassification.classify(input)))
            .withMysteryImages(images).withObjectImages(assets).withFindSettings(settings(count, environment, fallback, proof));
    }
    @Test
    void groupsKeepEveryTargetWithDistinctObjectsAndNoCollisions() {
        var images = new HashMap<String, MysteryImage.Analysis>();
        var cards = new ArrayList<Lesson.Card>();
        var analysis = MysteryImage.inspect(new BufferedImage(32, 32, BufferedImage.TYPE_INT_RGB));
        for (int index = 0; index < 15; index++) {
            var image = UUID.randomUUID().toString();
            cards.add(new Lesson.Card("word " + index, "", new Lesson.Picture(Lesson.PictureKind.UPLOAD, image), ""));
            images.put(image, analysis);
        }
        for (int requested : List.of(4, 6, 8, 12)) {
            for (int size : List.of(2, 3, 10, 15)) {
                var plan = FindObjects.plan(cards.subList(0, size), requested, images, Map.of());
                assertEquals(size, plan.size());
                for (int index = 0; index < size; index++) {
                    var question = plan.get(index);
                    var objects = question.scene().objects();
                    assertEquals(SceneTemplateRegistry.builtIn().defaultTemplate().display(), question.scene().template());
                    assertEquals(Math.min(size, requested), objects.size());
                    assertEquals(objects.size(), objects.stream().map(FindObjects.ObjectView::imageId).distinct().count());
                    var matches = objects.stream().filter(object -> question.target().equals(object.id())).toList();
                    assertEquals(1, matches.size());
                    assertEquals(cards.get(index).picture().value(), matches.getFirst().imageId());
                    for (int i = 0; i < objects.size(); i++) {
                        var a = objects.get(i).bounds();
                        assertTrue(a.x() >= 0 && a.y() >= 0 && a.x() + a.width() <= 1 && a.y() + a.height() <= 1);
                        for (int j = 0; j < i; j++) {
                            var b = objects.get(j).bounds();
                            assertTrue(a.x() + a.width() <= b.x() || b.x() + b.width() <= a.x()
                                || a.y() + a.height() <= b.y() || b.y() + b.height() <= a.y());
                        }
                    }
                }
            }
        }
    }
}
