package com.littleenglishquest;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

final class FindObjects {
    enum Mode { LISTENING, READING, LISTEN_READ }
    enum RevealMode { AUTO, TEACHER_CONTROLLED }
    enum Phase { READY, RUNNING, RESOLVED }
    enum Environment {
        AUTO, CLASSROOM, MAGIC_PLAYGROUND, PLAYROOM, KITCHEN, BEDROOM;

        String templateId() { return name().toLowerCase(java.util.Locale.ROOT).replace('_', '-'); }

        static Environment forTemplate(String id) {
            return List.of(values()).stream().filter(value -> value != AUTO && value.templateId().equals(id))
                .findFirst().orElse(null);
        }
    }

    record Settings(Integer count, Mode mode, Boolean acceptFewer, RevealMode revealMode,
                    Environment environment, Integer sceneSeed, Boolean acceptSceneFallback, String sceneProof,
                    Boolean forceMagicPlayground) {
        Settings(Integer count, Mode mode, Boolean acceptFewer, RevealMode revealMode) {
            this(count, mode, acceptFewer, revealMode, null, null, null, null);
        }
        Settings(Integer count, Mode mode, Boolean acceptFewer, RevealMode revealMode, Environment environment,
                 Integer sceneSeed, Boolean acceptSceneFallback, String sceneProof) {
            this(count, mode, acceptFewer, revealMode, environment, sceneSeed, acceptSceneFallback, sceneProof, null);
        }

        Environment effectiveEnvironment() {
            return Boolean.TRUE.equals(forceMagicPlayground) ? Environment.MAGIC_PLAYGROUND : environment;
        }
        Settings withRevealMode(RevealMode value) {
            return new Settings(count, mode, acceptFewer, value, environment, sceneSeed, acceptSceneFallback, sceneProof, forceMagicPlayground);
        }
        static Settings resolve(Settings input) {
            int count = input == null || input.count == null ? 6 : input.count;
            if (!List.of(4, 6, 8, 12).contains(count))
                throw new RoomError(org.springframework.http.HttpStatus.BAD_REQUEST, "INVALID_GAME_SETTINGS");
            return new Settings(count, input == null || input.mode == null ? Mode.LISTEN_READ : input.mode,
                input != null && Boolean.TRUE.equals(input.acceptFewer),
                input == null || input.revealMode == null ? RevealMode.AUTO : input.revealMode,
                input == null || input.environment == null ? Environment.MAGIC_PLAYGROUND : input.environment,
                input == null ? null : input.sceneSeed, input != null && Boolean.TRUE.equals(input.acceptSceneFallback),
                input == null ? null : input.sceneProof, input != null && Boolean.TRUE.equals(input.forceMagicPlayground));
        }
    }

    record PreparedAsset(String key, SmartPlacement.ImageSize size) {}
    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    record ObjectView(String id, String imageId, SceneTemplate.Bounds bounds, boolean lowResolution, String asset,
                      SceneTemplate.Bounds visualBounds, SceneTemplate.Bounds imageBounds,
                      SceneTemplate.Alignment alignment, SmartPlacement.RenderMode renderMode, Double frameInset) {
        ObjectView(String id, String imageId, SceneTemplate.Bounds bounds, boolean lowResolution, String asset) {
            this(id, imageId, bounds, lowResolution, asset, null, null, null, null, null);
        }
    }
    record Scene(UUID id, int seed, int requestedCount, int rowCount, List<ObjectView> objects, SceneTemplate.Display template) {
        Scene {
            if (template == null) template = SceneTemplateRegistry.builtIn().defaultTemplate().display();
        }
    }
    record Question(Scene scene, String target) {}
    record SceneGroup(int start, int end, List<Integer> objects) {}
    record Progress(int attempts, String selected, Boolean correct, boolean awaiting, String word) {
        Progress forStudent() {
            return new Progress(attempts, selected, awaiting ? null : correct, awaiting, null);
        }
    }
    record View(Scene scene, Mode mode, RevealMode revealMode, Phase phase, String prompt, String speech, String meaning,
                String target, Progress self, Map<UUID, Progress> players, List<String> imageFailures) {}

    static final class Round {
        final Question question;
        final Map<String, Progress> progress = new HashMap<>();
        final Set<String> imageFailures = new LinkedHashSet<>();
        Phase phase = Phase.READY;

        Round(Question question) { this.question = question; }
    }

    static List<SceneGroup> sceneGroups(int total, int requested) {
        if (total == 0) return List.of();
        int count = Math.min(requested, total);
        int groups = Math.ceilDiv(total, count);
        var scenes = new ArrayList<SceneGroup>();
        for (int start = 0, group = 0; group < groups; group++) {
            int end = start + total / groups + (group < total % groups ? 1 : 0);
            var slots = new ArrayList<Integer>();
            for (int index = start; index < end; index++) slots.add(index);
            for (int index = 0; slots.size() < count; index++) {
                if (index < start || index >= end) slots.add(index);
            }
            scenes.add(new SceneGroup(start, end, List.copyOf(slots)));
            start = end;
        }
        return List.copyOf(scenes);
    }

    static List<Question> plan(List<Lesson.Card> cards, int requested, Map<String, MysteryImage.Analysis> images,
                               Map<String, PreparedAsset> assets) {
        return magicPlan(cards, requested, images, assets, ThreadLocalRandom.current().nextInt());
    }

    static List<Question> magicPlan(List<Lesson.Card> cards, int requested, Map<String, MysteryImage.Analysis> images,
                                    Map<String, PreparedAsset> assets, int runSeed) {
        var template = SceneTemplateRegistry.builtIn().resolve(null, null).display();
        var questions = new ArrayList<Question>();
        var seeds = new Random(runSeed);
        for (var group : sceneGroups(cards.size(), requested)) {
            var slots = new ArrayList<>(group.objects());
            // A seed and visible object order must not reconstruct the teacher's question order.
            slots.sort(java.util.Comparator.comparing(index -> cards.get(index).picture().value()));
            int count = slots.size();
            int seed = seeds.nextInt();
            var random = new Random(seed);
            Collections.shuffle(slots, random);
            int columns = count > 4 ? 3 : 2;
            int rows = Math.ceilDiv(count, columns);
            double width = columns == 3 ? .27 : .36;
            double height = .74 / rows;
            var objects = new ArrayList<ObjectView>();
            var ids = new HashMap<Integer, String>();
            for (int row = 0; row < rows; row++) {
                int rowSize = count / rows + (row < count % rows ? 1 : 0);
                for (int column = 0; column < rowSize; column++) {
                    int index = slots.get(objects.size());
                    String image = cards.get(index).picture().value();
                    String id = UUID.randomUUID().toString();
                    ids.put(index, id);
                    var bounds = new SceneTemplate.Bounds((column + .5) / rowSize - width / 2 + (random.nextDouble() - .5) * .045,
                        (row + .47) / rows - height / 2 + (random.nextDouble() - .5) * .18 / rows, width, height);
                    var asset = assets.get(image);
                    objects.add(new ObjectView(id, image, bounds, images.get(image).quality.lowResolution(), asset == null ? null : asset.key()));
                }
            }
            var scene = new Scene(UUID.randomUUID(), seed, requested, rows, List.copyOf(objects), template);
            for (int index = group.start(); index < group.end(); index++) questions.add(new Question(scene, ids.get(index)));
        }
        return List.copyOf(questions);
    }
}
