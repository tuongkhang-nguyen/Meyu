package com.littleenglishquest;

import static com.littleenglishquest.FindObjects.Environment.*;
import static org.springframework.http.HttpStatus.CONFLICT;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.Collectors;

final class FindSceneResolver {
    record Plan(List<FindObjects.Question> questions, String fallback, String proof) {
        List<FindObjects.Scene> scenes() {
            return questions.stream().map(FindObjects.Question::scene).distinct().toList();
        }
    }

    private FindSceneResolver() {}

    static Plan prepare(GameDeck deck, boolean preview) {
        var settings = deck.findSettings();
        var environment = settings.effectiveEnvironment();
        int seed = settings.sceneSeed() == null ? ThreadLocalRandom.current().nextInt() : settings.sceneSeed();
        String fallback = null;
        List<FindObjects.Question> questions = null;
        if (environment != MAGIC_PLAYGROUND) {
            var registry = SceneTemplateRegistry.builtIn();
            var content = deck.vocabulary() == null || deck.vocabulary().summary() == null
                ? VocabularyClassification.classify(VocabularyClassification.lesson(new Lesson.Draft("", "", deck.cards())))
                : deck.vocabulary().summary();
            var entries = content.entries().stream().collect(Collectors.toMap(entry -> LessonDecks.key(entry.word()),
                entry -> entry, (first, second) -> first));
            var items = items(deck, entries);
            boolean automatic = environment == AUTO;
            var candidates = registry.available().stream().filter(template -> template.renderer() != SceneTemplate.Renderer.MAGIC_PLAYGROUND)
                .filter(template -> automatic ? template.compatibleTopics().contains(content.topic())
                    || content.topic() == VocabularyClassification.Topic.MIXED || content.topic() == VocabularyClassification.Topic.GENERAL
                    : template.id().equals(environment.templateId())).toList();
            fallback = candidates.isEmpty() && !automatic ? "UNAVAILABLE" : "INCOMPATIBLE";
            long best = Long.MIN_VALUE;
            for (var template : candidates) {
                if (items.stream().anyMatch(item -> SceneTemplateCompatibility.conflictsWithDecoration(template, item.classification()))) {
                    fallback = "DECORATION_CONFLICT";
                    continue;
                }
                var matches = items.stream().map(item -> SceneTemplateCompatibility.template(template, content.topic(),
                    item.classification())).toList();
                if (matches.contains(SceneTemplateCompatibility.Match.INCOMPATIBLE)) continue;
                long natural = matches.stream().filter(match -> match != SceneTemplateCompatibility.Match.FALLBACK).count();
                if (automatic && natural * 4 < items.size() * 3L) continue;
                var attempt = indoorPlan(template, items, settings.count(), seed);
                if (attempt.fallback() != null) {
                    fallback = attempt.fallback();
                    continue;
                }
                long semantic = matches.stream().mapToInt(FindSceneResolver::placementScore).sum();
                long rank = attempt.naturalScore() * 100L + semantic + (template.compatibleTopics().contains(content.topic()) ? 1 : 0);
                if (rank > best) {
                    best = rank;
                    questions = attempt.questions();
                }
            }
        }
        if (questions == null) {
            if (!preview && environment != AUTO && environment != MAGIC_PLAYGROUND
                && !Boolean.TRUE.equals(settings.acceptSceneFallback())) {
                throw new RoomError(CONFLICT, "FIND_SCENE_CONFIRM_FALLBACK");
            }
            questions = FindObjects.magicPlan(deck.cards(), settings.count(), deck.mysteryImages(), deck.objectImages(), seed);
        } else fallback = null;
        String proof = proof(deck, questions);
        if (!preview && settings.sceneProof() != null && !settings.sceneProof().equals(proof)) {
            throw new RoomError(CONFLICT, "FIND_SCENE_CHANGED");
        }
        return new Plan(questions, fallback, proof);
    }

    private static List<SmartPlacement.Item> items(GameDeck deck, Map<String, VocabularyClassification.Entry> entries) {
        var items = new ArrayList<SmartPlacement.Item>();
        for (var card : deck.cards()) {
            var word = card.word();
            String image = card.picture().value();
            var analysis = deck.mysteryImages().get(image);
            var original = new SmartPlacement.ImageSize(analysis.region.sourceWidth(), analysis.region.sourceHeight(), 0, 0);
            var asset = deck.objectImages().get(image);
            var entry = entries.get(LessonDecks.key(word));
            if (entry == null) {
                entry = VocabularyClassification.classify(new VocabularyClassification.Input(
                    List.of(new VocabularyClassification.Term(image, word, card.meaning())), List.of(), null)).entries().getFirst();
            }
            // Asset order is independent of question order. Public IDs are minted per scene.
            items.add(new SmartPlacement.Item(image, entry.vocabularyId(), word, image, asset == null ? null : asset.key(),
                analysis.quality.lowResolution(), asset == null ? ObjectImage.Status.FALLBACK : ObjectImage.Status.PROCESSED,
                original, asset == null ? original : asset.size(), entry));
        }
        return items;
    }

    private static int placementScore(SceneTemplateCompatibility.Match match) {
        return switch (match) {
            case PREFERRED -> 2;
            case COMPATIBLE -> 1;
            default -> 0;
        };
    }

    private record Attempt(List<FindObjects.Question> questions, String fallback, int naturalScore) {}

    private static Attempt indoorPlan(SceneTemplate template, List<SmartPlacement.Item> items, int requested, int seed) {
        var questions = new ArrayList<FindObjects.Question>();
        int naturalScore = 0;
        var seeds = new Random(seed);
        var slots = template.zones().stream().flatMap(zone -> zone.slots().stream())
            .collect(Collectors.toMap(SceneTemplate.Slot::id, slot -> slot));
        for (var group : FindObjects.sceneGroups(items.size(), requested)) {
            int sceneSeed = seeds.nextInt();
            var result = SmartPlacement.place(template, group.objects().stream().map(items::get).toList(), sceneSeed);
            if (result.fallback() != null) return new Attempt(List.of(), result.fallback().name(), 0);
            if (result.objects().size() != group.objects().size()) return new Attempt(List.of(), "CAPACITY", 0);
            naturalScore += result.objects().stream().mapToInt(placed -> placementScore(placed.reason())).sum();
            var ids = new HashMap<String, String>();
            var objects = result.objects().stream().map(placed -> {
                var item = placed.item();
                String id = UUID.randomUUID().toString();
                ids.put(item.id(), id);
                Double frameInset = placed.renderMode() == SmartPlacement.RenderMode.FRAMED_OBJECT
                    && !slots.get(placed.slotId()).canonicalWords().isEmpty() ? .03 : null;
                return new FindObjects.ObjectView(id, item.imageId(), placed.bounds(), item.lowResolution(), item.asset(),
                    placed.visualBounds(), placed.imageBounds(), placed.alignment(), placed.renderMode(), frameInset);
            }).toList();
            var scene = new FindObjects.Scene(UUID.randomUUID(), sceneSeed, requested, 1, objects, template.display());
            for (int index = group.start(); index < group.end(); index++) {
                questions.add(new FindObjects.Question(scene, ids.get(items.get(index).id())));
            }
        }
        return new Attempt(List.copyOf(questions), null, naturalScore);
    }

    private static String proof(GameDeck deck, List<FindObjects.Question> questions) {
        var material = new StringBuilder(deck.cards().toString());
        for (var scene : questions.stream().map(FindObjects.Question::scene).distinct().toList()) {
            material.append(scene.template()).append(scene.seed()).append(scene.requestedCount());
            for (var object : scene.objects()) {
                material.append(new FindObjects.ObjectView("", object.imageId(), object.bounds(), object.lowResolution(),
                    object.asset(), object.visualBounds(), object.imageBounds(), object.alignment(), object.renderMode(), object.frameInset()));
            }
        }
        try {
            return HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
                .digest(material.toString().getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException(unavailable);
        }
    }
}
