package com.littleenglishquest;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

final class VocabularyClassification {
    enum Category {
        SCHOOL_SUPPLIES, FURNITURE, FIXTURES, HOUSEHOLD, KITCHENWARE, FOOD, FRUIT, VEGETABLE, DRINK, ANIMAL, INSECT,
        TOY, SPORTS, TRANSPORT, CLOTHING, ACCESSORY, ELECTRONICS, NATURE, WEATHER, BODY_PART, PERSON, OCCUPATION,
        PLACE, COLOR, SHAPE, NUMBER, ACTION, EMOTION, ABSTRACT, MATERIAL, GENERAL
    }
    enum Zone { GENERAL_DISPLAY, DESK, TABLE, SHELF, FLOOR, WALL, CABINET, BASKET, COUNTER, BED, GROUND, TREE, ROAD, SKY, WATER }
    enum Size { SMALL, MEDIUM, LARGE }
    enum Source { EXACT_MATCH, PHRASE_MATCH, ALIAS_MATCH, CONTEXT_MATCH, FALLBACK }
    enum Confidence { HIGH, MEDIUM, LOW }
    enum Topic { SCHOOL, HOME, TOYS, FOOD, ANIMALS, NATURE, TRANSPORT, CLOTHING, BODY, FAMILY, SPORTS, COLORS_AND_SHAPES, ACTIONS, MIXED, GENERAL }
    enum Scene { CLASSROOM, PLAYROOM, BEDROOM, LIVING_ROOM, KITCHEN, MARKET, GARDEN, ZOO, STREET, MAGIC_PLAYGROUND }

    record Term(String vocabularyId, String word, String meaning, List<String> lessonTitles) {
        Term(String vocabularyId, String word, String meaning) { this(vocabularyId, word, meaning, List.of()); }
        Term { lessonTitles = List.copyOf(lessonTitles); }
    }
    record Input(List<Term> terms, List<String> context, String declaredTopic) {
        Input {
            terms = List.copyOf(terms);
            context = List.copyOf(context);
        }
    }
    record Entry(String vocabularyId, String word, String normalizedWord, Category category, List<Zone> preferredZones,
                 Size sizeHint, Source classificationSource, Confidence confidenceLevel, boolean ambiguous) {}
    record Summary(String declaredTopic, Topic topic, Scene scene, int classified, List<Entry> entries) {}
    record Preparation(Input input, Summary summary) {}
    private record Sense(String canonical, Category category, List<Zone> zones, Size size, List<String> meanings,
                         List<String> contexts, List<Topic> topics) {}
    private record Dictionary(Map<String, List<Sense>> exact, Map<String, List<Sense>> aliases) {
        List<Sense> find(String key) { return exact.getOrDefault(key, aliases.getOrDefault(key, List.of())); }
    }
    private record TopicProfile(Topic topic, Set<Category> anchors, Set<Category> compatible, List<String> hints) {}
    private record SceneProfile(Scene scene, Set<Category> anchors, Set<Category> compatible, Set<Topic> topics) {}

    private static final Dictionary DICTIONARY = loadDictionary();
    private static final List<TopicProfile> TOPICS = List.of(
        topic(Topic.SCHOOL, "school,school things,school supplies,classroom,trường học,lớp học,đồ dùng học tập", "SCHOOL_SUPPLIES", "FURNITURE,FIXTURES,ELECTRONICS"),
        topic(Topic.HOME, "home,house,household,kitchen,bedroom,đồ dùng gia đình,nhà bếp,nội thất", "HOUSEHOLD,FURNITURE,KITCHENWARE", "FIXTURES,ELECTRONICS"),
        topic(Topic.TOYS, "toys,toy,playroom,đồ chơi", "TOY", ""),
        topic(Topic.FOOD, "food,fruit,fruits,vegetables,thức ăn,trái cây,hoa quả,rau củ", "FOOD,FRUIT,VEGETABLE,DRINK", "KITCHENWARE"),
        topic(Topic.ANIMALS, "animals,animal,zoo,pets,động vật,thú cưng", "ANIMAL,INSECT", ""),
        topic(Topic.NATURE, "nature,garden,weather,thiên nhiên,thời tiết,khu vườn", "NATURE,WEATHER", "INSECT,VEGETABLE,FRUIT"),
        topic(Topic.TRANSPORT, "transport,vehicles,traffic,phương tiện,giao thông", "TRANSPORT", "FIXTURES"),
        topic(Topic.CLOTHING, "clothes,clothing,accessories,quần áo,phụ kiện", "CLOTHING,ACCESSORY", ""),
        topic(Topic.BODY, "body,body parts,cơ thể,bộ phận cơ thể", "BODY_PART", ""),
        topic(Topic.FAMILY, "family,gia đình", "PERSON", ""),
        topic(Topic.SPORTS, "sports,sport,thể thao", "SPORTS", "ACTION"),
        topic(Topic.COLORS_AND_SHAPES, "color,colors,colour,colours,shapes,màu sắc,hình dạng", "COLOR,SHAPE", ""),
        topic(Topic.ACTIONS, "actions,activities,verbs,hành động,động từ", "ACTION", ""));
    private static final List<SceneProfile> SCENES = List.of(
        scene(Scene.CLASSROOM, Topic.SCHOOL, "SCHOOL_SUPPLIES", "FURNITURE,FIXTURES,ELECTRONICS"),
        scene(Scene.PLAYROOM, Topic.TOYS, "TOY", "FURNITURE,SPORTS"),
        scene(Scene.BEDROOM, Topic.HOME, "CLOTHING,ACCESSORY", "FURNITURE,HOUSEHOLD,FIXTURES"),
        scene(Scene.LIVING_ROOM, Topic.HOME, "FURNITURE,HOUSEHOLD", "FIXTURES,ELECTRONICS"),
        scene(Scene.KITCHEN, Topic.FOOD, "KITCHENWARE,FOOD,DRINK", "FRUIT,VEGETABLE,FURNITURE"),
        scene(Scene.MARKET, Topic.FOOD, "FRUIT,VEGETABLE", "FOOD,DRINK"),
        scene(Scene.GARDEN, Topic.NATURE, "NATURE,INSECT", "VEGETABLE,FRUIT,WEATHER"),
        scene(Scene.ZOO, Topic.ANIMALS, "ANIMAL", "INSECT,NATURE"),
        scene(Scene.STREET, Topic.TRANSPORT, "TRANSPORT", "FIXTURES,PLACE"));

    static Input lesson(Lesson.Draft draft) {
        var terms = new ArrayList<Term>();
        for (int index = 0; index < draft.cards().size(); index++) {
            var card = draft.cards().get(index);
            terms.add(new Term(Integer.toString(index), card.word(), card.meaning()));
        }
        return new Input(terms, List.of(Objects.toString(draft.name(), ""), Objects.toString(draft.note(), "")), null);
    }

    static Summary classify(Input input) {
        var context = input.context().stream().map(VocabularyClassification::normalize).toList();
        var known = new EnumMap<Category, Integer>(Category.class);
        var entries = new ArrayList<Entry>();
        var evidenceWords = new LinkedHashSet<String>();
        for (var term : input.terms()) {
            var entry = classify(term, context, null);
            entries.add(entry);
            if (entry.confidenceLevel() == Confidence.HIGH && evidenceWords.add(entry.normalizedWord()))
                known.merge(entry.category(), 1, Integer::sum);
        }
        var peerTopic = topicFor(known, List.of(), input.terms().size(), 2);
        for (int index = 0; index < entries.size(); index++) {
            if (entries.get(index).ambiguous()) entries.set(index, classify(input.terms().get(index), context, peerTopic));
        }
        var counts = new EnumMap<Category, Integer>(Category.class);
        entries.stream().filter(entry -> entry.category() != Category.GENERAL)
            .forEach(entry -> counts.merge(entry.category(), 1, Integer::sum));
        var topic = topicFor(counts, context, entries.size(), 1);
        return new Summary(input.declaredTopic(), topic, sceneFor(counts, topic, entries.size()),
            counts.values().stream().mapToInt(Integer::intValue).sum(), List.copyOf(entries));
    }

    private static Entry classify(Term term, List<String> context, Topic peer) {
        String key = normalize(term.word());
        var candidates = DICTIONARY.find(key);
        if (candidates.isEmpty()) return fallback(term, key, false);
        var source = !DICTIONARY.exact().containsKey(key) ? Source.ALIAS_MATCH
            : key.contains(" ") ? Source.PHRASE_MATCH : Source.EXACT_MATCH;
        Sense sense = candidates.getFirst();
        if (candidates.size() == 1) return result(term, sense, source, Confidence.HIGH);
        String meaning = normalize(term.meaning());
        var byMeaning = strongest(candidates, candidate -> strength(List.of(meaning), candidate.meanings()));
        if (byMeaning != null) return result(term, byMeaning, Source.CONTEXT_MATCH, Confidence.HIGH);
        var lessonTitles = term.lessonTitles().stream().map(VocabularyClassification::normalize).toList();
        var byLesson = strongest(candidates, candidate -> strength(lessonTitles, candidate.contexts()));
        if (byLesson != null) return result(term, byLesson, Source.CONTEXT_MATCH, Confidence.MEDIUM);
        var byContext = strongest(candidates, candidate -> strength(context, candidate.contexts()));
        if (byContext != null) return result(term, byContext, Source.CONTEXT_MATCH, Confidence.MEDIUM);
        // Peer evidence is collected only from the first pass and never propagates.
        var byPeers = peer == null ? null : strongest(candidates, candidate -> candidate.topics().contains(peer) ? 1 : 0);
        return byPeers == null ? fallback(term, key, true) : result(term, byPeers, Source.CONTEXT_MATCH, Confidence.MEDIUM);
    }

    private static Sense strongest(List<Sense> senses, java.util.function.ToIntFunction<Sense> score) {
        int best = 0;
        Sense winner = null;
        for (var sense : senses) {
            int value = score.applyAsInt(sense);
            if (value > best) { best = value; winner = sense; }
            else if (value == best) winner = null;
        }
        return winner;
    }

    private static int strength(List<String> text, List<String> hints) {
        return hints.stream().filter(hint -> text.stream().anyMatch(value -> (" " + value + " ").contains(" " + hint + " ")))
            .mapToInt(hint -> hint.split(" ").length).max().orElse(0);
    }

    private static Topic topicFor(Map<Category, Integer> counts, List<String> context, int total, int minimumAnchors) {
        Topic winner = Topic.GENERAL;
        int best = 0;
        for (var profile : TOPICS) {
            int anchors = count(counts, profile.anchors());
            int compatible = anchors + count(counts, profile.compatible());
            if (anchors < minimumAnchors || compatible * 3 < total * 2) continue;
            int score = anchors * 4 + compatible * 2 + Math.min(2, strength(context, profile.hints()));
            if (score > best) { best = score; winner = profile.topic(); }
            else if (score == best) winner = Topic.MIXED;
        }
        return winner == Topic.GENERAL && counts.size() > 1 ? Topic.MIXED : winner;
    }

    private static Scene sceneFor(Map<Category, Integer> counts, Topic topic, int total) {
        Scene winner = Scene.MAGIC_PLAYGROUND;
        int best = 0;
        for (var profile : SCENES) {
            int anchors = count(counts, profile.anchors());
            int compatible = anchors + count(counts, profile.compatible());
            if (anchors == 0 || compatible * 4 < total * 3) continue;
            int score = anchors * 3 + compatible * 2 + (profile.topics().contains(topic) ? 3 : 0);
            if (score > best) { best = score; winner = profile.scene(); }
            else if (score == best) winner = Scene.MAGIC_PLAYGROUND;
        }
        return winner;
    }

    private static int count(Map<Category, Integer> counts, Set<Category> categories) {
        return categories.stream().mapToInt(category -> counts.getOrDefault(category, 0)).sum();
    }

    private static Entry result(Term term, Sense sense, Source source, Confidence confidence) {
        return new Entry(term.vocabularyId(), term.word(), sense.canonical(), sense.category(), sense.zones(), sense.size(), source, confidence, false);
    }

    private static Entry fallback(Term term, String key, boolean ambiguous) {
        return new Entry(term.vocabularyId(), term.word(), key, Category.GENERAL, List.of(Zone.GENERAL_DISPLAY),
            Size.MEDIUM, Source.FALLBACK, Confidence.LOW, ambiguous);
    }

    static String normalize(String input) {
        return Normalizer.normalize(Objects.toString(input, ""), Normalizer.Form.NFKC).toLowerCase(Locale.ROOT)
            .replace('’', '\'').replaceAll("[\\p{P}\\p{Z}\\s&&[^']]+", " ").strip()
            .replaceAll("^'+|'+$", "").strip();
    }

    private static TopicProfile topic(Topic topic, String hints, String anchors, String compatible) {
        return new TopicProfile(topic, Set.copyOf(enums(Category.class, anchors)), Set.copyOf(enums(Category.class, compatible)), words(hints));
    }

    private static SceneProfile scene(Scene scene, Topic topic, String anchors, String compatible) {
        return new SceneProfile(scene, Set.copyOf(enums(Category.class, anchors)), Set.copyOf(enums(Category.class, compatible)), Set.of(topic));
    }

    private static List<String> words(String list) {
        return list.isBlank() ? List.of() : List.of(list.split(",")).stream().map(VocabularyClassification::normalize).toList();
    }

    private static <E extends Enum<E>> List<E> enums(Class<E> type, String values) {
        return values.isBlank() ? List.of() : List.of(values.split(",")).stream().map(value -> Enum.valueOf(type, value)).toList();
    }

    private static Dictionary loadDictionary() {
        var exact = new HashMap<String, List<Sense>>();
        var aliases = new HashMap<String, List<Sense>>();
        try (var reader = new BufferedReader(new InputStreamReader(Objects.requireNonNull(
                VocabularyClassification.class.getResourceAsStream("/vocabulary-dictionary.txt")), StandardCharsets.UTF_8))) {
            for (String line; (line = reader.readLine()) != null;) {
                if (line.isBlank() || line.startsWith("#")) continue;
                var fields = line.split("\\|", -1);
                var zones = enums(Zone.class, fields[1]);
                for (String entry : fields[3].split(";")) {
                    var names = entry.split("~");
                    var sense = new Sense(normalize(names[0]), Category.valueOf(fields[0]),
                        zones.isEmpty() ? List.of(Zone.GENERAL_DISPLAY) : zones, Size.valueOf(fields[2]),
                        fields.length > 4 ? words(fields[4]) : List.of(), fields.length > 5 ? words(fields[5]) : List.of(),
                        fields.length > 6 ? enums(Topic.class, fields[6]) : List.of());
                    exact.computeIfAbsent(sense.canonical(), key -> new ArrayList<>()).add(sense);
                    for (int index = 1; index < names.length; index++)
                        aliases.computeIfAbsent(normalize(names[index]), key -> new ArrayList<>()).add(sense);
                }
            }
        } catch (IOException failure) {
            throw new IllegalStateException("Cannot read vocabulary dictionary", failure);
        }
        // A canonical spelling may also represent an alias of another sense (for example, rubber).
        exact.forEach((key, senses) -> senses.addAll(aliases.getOrDefault(key, List.of())));
        return new Dictionary(Map.copyOf(exact), Map.copyOf(aliases));
    }
}
