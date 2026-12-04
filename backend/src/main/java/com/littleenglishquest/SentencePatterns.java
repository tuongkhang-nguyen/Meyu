package com.littleenglishquest;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import static com.littleenglishquest.VocabularyClassification.Category;

final class SentencePatterns {
    private static final List<String> LOCATIONS = List.of("in", "on", "under", "behind", "next to", "in front of");
    private static final List<String> POSSESSIVES = List.of("my", "your", "his", "her", "our", "their", "its");
    private static final List<List<String>> AUTHORED_GROUPS = List.of(
        List.of("mine", "yours", "his", "hers", "ours", "theirs"), List.of("this", "that", "these", "those"),
        List.of("me", "you", "him", "her", "it", "us", "them"), List.of("was", "were"),
        List.of("have", "has"), List.of("some", "any", "much", "many"), List.of("there", "they\u0027re", "their"),
        List.of("now", "today", "right now", "always", "usually", "sometimes", "rarely", "never"),
        List.of("next", "last", "tomorrow", "yesterday", "soon", "later", "ago"));
    private static final List<String> ARTICLES = List.of("a", "an");
    private static final Map<String, String> POSITION = Map.of("in", "trong", "on", "trên", "under", "dưới",
        "behind", "phía sau", "next to", "bên cạnh", "in front of", "phía trước");
    private static final Map<String, String> OWNER = Map.of("my", "con", "your", "bạn", "his", "bạn ấy nam",
        "her", "bạn ấy nữ", "our", "chúng mình", "their", "các bạn ấy");
    private static final String TERM = "[a-z]+(?:[ -][a-z]+){0,2}";
    private static final Set<Category> OBJECTS = Set.of(Category.SCHOOL_SUPPLIES, Category.TOY, Category.FURNITURE,
        Category.HOUSEHOLD, Category.ELECTRONICS, Category.ACCESSORY, Category.KITCHENWARE, Category.FRUIT,
        Category.VEGETABLE, Category.ANIMAL, Category.INSECT, Category.TRANSPORT);
    private static final Set<Category> MOVABLE = Set.of(Category.SCHOOL_SUPPLIES, Category.TOY, Category.ACCESSORY, Category.KITCHENWARE);
    private static final Set<Category> DETAIL = Set.of(Category.COLOR, Category.SHAPE, Category.EMOTION);
    private static final List<String> ADJECTIVES = List.of("big", "small", "long", "short", "tall", "little", "new", "old");
    private static final Pattern LOCATION = Pattern.compile("(it (?:is)|the (" + TERM + ") (?:is|are)) (" + String.join("|", LOCATIONS) + ") the (" + TERM + ")");
    private static final Pattern POSSESSION = Pattern.compile("(this|that|it) is (" + String.join("|", POSSESSIVES) + ") (" + TERM + ")");
    private static final Pattern IDENTIFY = Pattern.compile("(this|that|it) is (a|an) (" + TERM + ")");
    private static final Pattern NUMBER = Pattern.compile("(these|those) are (" + TERM + ")");
    private static final Pattern ACTION = Pattern.compile("i (can|like) (" + TERM + ")");
    private static final Pattern DETAIL_FRAME = Pattern.compile("(it|the (" + TERM + ")) is (" + TERM + ")");

    record Blank(String frame, String word, List<String> options, String topic) {}
    record Candidate(String sentence, String meaning, String topic) {}
    private record Word(String key, String meaning, Category category) {}
    private record Position(String subject, String relation, String place) {}

    private final Map<String, String> vocabularyMeanings = new LinkedHashMap<>();
    private final Map<String, Word> words = new LinkedHashMap<>();
    private final List<Curriculum.Row> grammar;
    private final List<String> context;
    private final SentenceRuleRegistry registry;

    SentencePatterns(List<Curriculum.Row> grammar, List<Curriculum.Row> vocabulary) {
        this.grammar = grammar;
        registry = new SentenceRuleRegistry(this, grammar, vocabulary);
        context = grammar.stream().map(row -> key(row.get("pattern") + " " + row.get("title") + " " + row.get("explanation"))).toList();
        if (vocabulary.isEmpty() || grammar.isEmpty()) return;
        var terms = new ArrayList<VocabularyClassification.Term>();
        var meanings = new LinkedHashMap<String, String>();
        var conflicting = new java.util.HashSet<String>();
        for (var row : vocabulary) {
            String word = key(row.get("word"));
            String meaning = row.get("meaning").strip();
            if (!word.matches(TERM) || meaning.isBlank() || meaning.matches(".*[;|/?!\\r\\n].*")) continue;
            var previous = meanings.putIfAbsent(word, meaning);
            if (previous != null && !key(previous).equals(key(meaning))) conflicting.add(word);
        }
        meanings.forEach((word, meaning) -> {
            if (!conflicting.contains(word)) {
                terms.add(new VocabularyClassification.Term(word, word, meaning));
                vocabularyMeanings.put(word, meaning);
            }
        });
        var vocabularyContext = grammar.stream().map(row -> row.get("title") + " " + row.get("explanation")).toList();
        for (var entry : VocabularyClassification.classify(new VocabularyClassification.Input(terms, vocabularyContext, null)).entries()) {
            String word = entry.vocabularyId();
            if (!entry.ambiguous() && entry.confidenceLevel() != VocabularyClassification.Confidence.LOW
                && (entry.category() != Category.ACTION || word.equals(entry.normalizedWord()))) {
                words.put(word, new Word(word, meanings.get(word), entry.category()));
            }
        }
        for (String adjective : ADJECTIVES) {
            if (meanings.containsKey(adjective) && !conflicting.contains(adjective))
                words.putIfAbsent(adjective, new Word(adjective, meanings.get(adjective), Category.COLOR));
        }
    }

    List<String> grammarOptions(String word, Curriculum.Row related) {
        if (word == null) return List.of();
        String answer = key(word);
        var groups = List.of(LOCATIONS, POSSESSIVES, ARTICLES);
        for (var group : groups) {
            if (!group.contains(answer)) continue;
            if (group == ARTICLES) return ARTICLES;
            var rows = new ArrayList<Curriculum.Row>();
            if (related != null) rows.add(related);
            rows.addAll(grammar);
            for (var row : rows) {
                var options = java.util.Arrays.stream(row.get("pattern").split("/")).map(SentencePatterns::key).toList();
                if (options.size() > 1 && options.contains(answer) && group.containsAll(options)) return options;
            }
            if (group == LOCATIONS && locationTopic()) return LOCATIONS.subList(0, 3).contains(answer) ? LOCATIONS.subList(0, 3) : LOCATIONS;
        }
        var demonstratives = List.of("this", "that", "these", "those");
        if (demonstratives.contains(answer)) {
            var evidence = related == null ? grammar : List.of(related);
            var choices = demonstratives.stream().filter(value -> evidence.stream().anyMatch(row ->
                Pattern.compile("(?i)\\b" + value + " (?:is|are)\\b").matcher(row.get("pattern")).find())).toList();
            if (choices.size() > 1 && choices.contains(answer)) return choices;
        }
        for (var group : AUTHORED_GROUPS) {
            if (!group.contains(answer)) continue;
            for (var row : related == null ? grammar : List.of(related)) {
                for (String part : row.get("pattern").split(";")) {
                    var options = java.util.Arrays.stream(part.split("/")).map(String::strip).map(SentencePatterns::key)
                        .map(value -> value.replaceFirst("\\s*\\+.*$", "").strip()).toList();
                    if (options.size() > 1 && options.contains(answer) && group.containsAll(options)) return options;
                }
            }
        }
        return List.of();
    }

    List<Blank> blanks(String sentence, String normalized, Curriculum.Row related) {
        var result = new ArrayList<Blank>();
        var position = position(normalized);
        if (position != null) {
            addBlank(result, sentence, position.relation(), grammarOptions(position.relation(), related), "location");
            addBlank(result, sentence, position.subject(), peers(position.subject()), "location");
            addBlank(result, sentence, position.place(), peers(position.place()), "location");
            return result;
        }
        var possessive = POSSESSION.matcher(normalized);
        if (possessive.matches()) {
            addBlank(result, sentence, possessive.group(2), grammarOptions(possessive.group(2), related), "possession");
            addBlank(result, sentence, possessive.group(3), peers(possessive.group(3)), "possession");
            return result;
        }
        var identification = IDENTIFY.matcher(normalized);
        if (identification.matches()) {
            addBlank(result, sentence, identification.group(2), ARTICLES, "article");
            String noun = identification.group(3);
            var peers = peers(noun).stream().filter(other -> identification.group(2).equals(article(other))).toList();
            addBlank(result, sentence, noun, peers, "identification");
            return result;
        }
        var plural = NUMBER.matcher(normalized);
        if (plural.matches()) {
            String noun = plural.group(2);
            var singular = words.values().stream().filter(word -> noun.equals(plural(word.key()))).findFirst().orElse(null);
            var options = singular == null ? List.<String>of() : peers(singular.key()).stream().map(SentencePatterns::plural)
                .filter(value -> value != null).toList();
            addBlank(result, sentence, noun, options, "number");
            return result;
        }
        var registered = registry.blanks(sentence, normalized);
        if (!registered.isEmpty()) return registered;
        var action = ACTION.matcher(normalized);
        if (action.matches()) {
            addBlank(result, sentence, action.group(2), peers(action.group(2)), action.group(1));
            return result;
        }
        var detail = DETAIL_FRAME.matcher(normalized);
        if (detail.matches()) addBlank(result, sentence, detail.group(3), peers(detail.group(3)), "description");
        return result;
    }

    static void addBlank(List<Blank> result, String sentence, String word, List<String> peers, String topic) {
        if (word == null) return;
        var matcher = Pattern.compile("(?i)(?<![a-z])" + Pattern.quote(word) + "(?![a-z])").matcher(sentence);
        if (!matcher.find()) return;
        int start = matcher.start(), end = matcher.end();
        if (matcher.find()) return;
        result.add(new Blank(sentence.substring(0, start) + "___" + sentence.substring(end), sentence.substring(start, end), peers, topic));
    }

    private List<String> peers(String value) {
        var word = words.get(value);
        if (word == null) return List.of();
        return words.values().stream().filter(other -> other.category() == word.category()
            && !key(other.meaning()).equals(key(word.meaning()))).map(Word::key).toList();
    }

    List<Candidate> expand(List<String> seeds) {
        var result = new ArrayList<>(registry.expand(seeds));
        // Learn the location role from an attested sentence, including terms outside the shared picture dictionary.
        for (String seed : seeds) {
            var example = position(key(seed));
            if (example == null) continue;
            String name = example.place();
            if (vocabularyMeanings.containsKey(name)) words.putIfAbsent(name, new Word(name, vocabularyMeanings.get(name), Category.PLACE));
        }
        for (String seed : seeds) {
            String meaning = meaning(seed);
            if (!meaning.isBlank()) result.add(new Candidate(seed, meaning, "source"));
        }
        if (locationTopic()) {
            for (String seed : seeds) {
                var position = position(key(seed));
                if (position == null) continue;
                var name = words.get(position.subject());
                var place = words.get(position.place());
                if (place == null || name != null && !MOVABLE.contains(name.category())) continue;
                for (var word : words.values()) {
                    if (!singular(word.key()) || !MOVABLE.contains(word.category()) || name != null && name.category() != word.category() || word.key().equals(place.key())) continue;
                    add(result, "The " + word.key() + " is " + position.relation() + " the " + place.key(), "location");
                }
            }
        }
        var possession = seeds.stream().map(SentencePatterns::key).map(POSSESSION::matcher).filter(java.util.regex.Matcher::matches).toList();
        var owners = new java.util.LinkedHashSet<String>();
        for (var seed : possession) owners.add(seed.group(2));
        for (var row : grammar) {
            var template = POSSESSION.matcher(SentenceBuilder.normalizedEnglish(row.get("pattern")).replaceAll("(?:___|…|\\.{3})\\s*$", "placeholder"));
            if (template.matches()) owners.add(template.group(2));
            var parts = java.util.Arrays.stream(row.get("pattern").split("/")).map(SentencePatterns::key).toList();
            if (parts.stream().allMatch(POSSESSIVES::contains)) owners.addAll(parts);
        }
        boolean identify = hints("what is this|what is that|what's this|what's that|this is (?:a|an) |it is (?:a|an) |it's (?:a|an) |mạo từ|article|a\\s*/\\s*an");
        boolean number = hints("these are|those are|số nhiều|plural");
        var descriptionSeeds = seeds.stream().map(SentencePatterns::key).map(DETAIL_FRAME::matcher).filter(java.util.regex.Matcher::matches).toList();
        for (var word : words.values()) {
            if (OBJECTS.contains(word.category()) && singular(word.key()) && countable(word)) {
                if (identify && article(word.key()) != null) add(result, "It is " + article(word.key()) + " " + word.key(), "identification");
                if (number && plural(word.key()) != null) add(result, "These are " + plural(word.key()), "number");
                if (!possession.isEmpty() || hints("this is (?:my|your|his|her)|tính từ sở hữu|possessive")) {
                    for (String owner : owners) if (OWNER.containsKey(owner)) add(result, "This is " + owner + " " + word.key(), "possession");
                }
            }
            if (DETAIL.contains(word.category()) && hints("màu|color|colour|adjective|tính từ|miêu tả|describ")) {
                for (var seed : descriptionSeeds) {
                    var exemplar = words.get(seed.group(3));
                    if (exemplar != null && exemplar.category() == word.category() && word.category() != Category.SHAPE
                        && ADJECTIVES.contains(exemplar.key()) == ADJECTIVES.contains(word.key()))
                        add(result, capitalize(seed.group(1)) + " is " + word.key(), "description");
                }
            }
        }
        return result;
    }

    private void add(List<Candidate> result, String sentence, String topic) {
        String translation = meaning(sentence);
        if (!translation.isBlank()) result.add(new Candidate(sentence + ".", translation + ".", topic));
    }

    private String meaning(String sentence) {
        String value = key(sentence);
        var position = position(value);
        if (position != null) {
            String object = position.subject() == null ? "Nó" : translation(position.subject());
            String place = translation(position.place());
            if (object != null && place != null) return capitalize(object) + " ở " + POSITION.get(position.relation()) + " " + place;
        }
        var possessive = POSSESSION.matcher(value);
        if (possessive.matches()) {
            String noun = translation(possessive.group(3)), owner = OWNER.get(possessive.group(2));
            if (noun != null && owner != null) return demonstrative(possessive.group(1)) + " là " + noun + " của " + owner;
        }
        var identify = IDENTIFY.matcher(value);
        if (identify.matches()) {
            String noun = translation(identify.group(3));
            if (noun != null && identify.group(2).equals(article(identify.group(3))))
                return demonstrative(identify.group(1)) + " là " + (noun.toLowerCase(Locale.ROOT).startsWith("một ") ? noun : "một " + noun);
        }
        var number = NUMBER.matcher(value);
        if (number.matches()) {
            String noun = pluralMeaning(number.group(2));
            if (noun != null) return (number.group(1).equals("these") ? "Đây" : "Kia") + " là " + noun;
        }
        var action = ACTION.matcher(value);
        if (action.matches()) {
            String word = action.group(2);
            if (action.group(1).equals("can")) {
                String verb = actionMeaning(words.get(word));
                if (verb != null) return "Con có thể " + verb;
            } else {
                String noun = translation(word);
                if (noun == null) noun = pluralMeaning(word);
                if (noun != null) return "Con thích " + noun;
            }
        }
        var detail = DETAIL_FRAME.matcher(value);
        if (detail.matches()) {
            var adjective = words.get(detail.group(3));
            String subject = detail.group(2) == null ? "Nó" : translation(detail.group(2));
            if (adjective != null && subject != null && DETAIL.contains(adjective.category()) && adjective.category() != Category.SHAPE)
                return capitalize(subject) + " " + adjective.meaning();
        }
        String canonical = SentenceBuilder.normalizedEnglish(sentence);
        return sentence.endsWith("?") ? registry.questionMeaning(canonical) : registry.meaning(canonical);
    }

    boolean orderable(String normalized, String display, String meaning) {
        if (registry.orderable(normalized, display, meaning)) return true;
        var position = position(normalized);
        return position != null && (position.subject() == null || !meaning.isBlank())
            || NUMBER.matcher(normalized).matches() && (normalized.split(" ").length == 3 || !meaning.isBlank())
            || ACTION.matcher(normalized).matches() && (normalized.split(" ").length == 3 || !meaning.isBlank())
            || DETAIL_FRAME.matcher(normalized).matches() && normalized.split(" ").length == 3;
    }

    private boolean locationTopic() { return hints("where is|where's|giới từ|vị trí|preposition|(?:in|on|under)\\s*/"); }

    private boolean hints(String expression) {
        var pattern = Pattern.compile(expression);
        return context.stream().anyMatch(value -> pattern.matcher(value).find());
    }

    private String translation(String value) {
        var word = words.get(value);
        return word == null ? null : word.meaning();
    }

    private String pluralMeaning(String value) {
        return words.values().stream().filter(word -> OBJECTS.contains(word.category()) && value.equals(plural(word.key())))
            .map(word -> "những " + word.meaning()).findFirst().orElse(null);
    }

    private static Position position(String key) {
        var matcher = LOCATION.matcher(key);
        return matcher.matches() ? new Position(matcher.group(2), matcher.group(3), matcher.group(4)) : null;
    }

    private static String actionMeaning(Word word) {
        if (word == null || word.category() != Category.ACTION || !word.meaning().matches("[\\p{L} ]+")) return null;
        return word.meaning().replaceFirst("(?iu)^(?:to |hành động )", "");
    }

    List<String> values() { return List.copyOf(words.keySet()); }

    String verb(String value) { return actionMeaning(words.get(value)); }

    String finiteVerb(String value, boolean thirdPerson) {
        return words.keySet().stream().filter(word -> verb(word) != null && (thirdPerson ? value.equals(thirdPerson(word)) : value.equals(word)))
            .findFirst().map(this::verb).orElse(null);
    }

    private static String thirdPerson(String word) {
        if (word.equals("have")) return "has";
        if (word.matches(".*[^aeiou]y")) return word.substring(0, word.length() - 1) + "ies";
        return word.matches(".*(?:s|x|z|ch|sh|o)$") ? word + "es" : word + "s";
    }

    String progressive(String word) {
        if (verb(word) == null || !word.matches("[a-z]+")) return null;
        if (word.matches(".*(?:ie|ee|ye|oe)$")) return null;
        if (word.endsWith("e")) return word.substring(0, word.length() - 1) + "ing";
        if (word.matches(".*[^aeiou][aeiou][bdgmnprt]$")) {
            if (word.replaceAll("[^aeiou]", "").length() != 1) return null;
            return word + word.charAt(word.length() - 1) + "ing";
        }
        return word + "ing";
    }

    String progressiveMeaning(String value) {
        return words.keySet().stream().filter(word -> value.equals(progressive(word))).findFirst().map(this::verb).orElse(null);
    }

    String descriptor(String value) {
        var word = words.get(value);
        if (word == null || !DETAIL.contains(word.category()) || word.category() == Category.SHAPE) return null;
        if (word.category() == Category.COLOR && !ADJECTIVES.contains(value) && !word.meaning().startsWith("màu ")) return "màu " + word.meaning();
        return word.meaning();
    }

    String possession(String value) {
        var word = words.get(value);
        if (word == null || !OBJECTS.contains(word.category()) || !countable(word) || article(value) == null) return null;
        return article(value) + " " + value;
    }

    String objectPhrase(String value) {
        if (value.matches("(?:a|an) .+")) {
            String noun = value.substring(value.indexOf(" ") + 1);
            return value.equals(possession(noun)) ? "một " + translation(noun).replaceFirst("(?iu)^một ", "") : null;
        }
        return pluralMeaning(value);
    }

    String preference(String value) {
        var word = words.get(value);
        if (word == null) return null;
        if (Set.of("rice", "bread", "milk", "water", "juice", "tea", "football", "tennis", "basketball").contains(value)) return value;
        if ((OBJECTS.contains(word.category()) || word.category() == Category.FOOD) && countable(word)) return plural(value);
        return null;
    }

    String preferenceMeaning(String value) {
        return words.values().stream().filter(word -> value.equals(preference(word.key()))).findFirst().map(Word::meaning).orElse(null);
    }

    private static boolean countable(Word word) {
        return !Set.of("paper", "soap", "glue", "plastic", "glass", "wood", "metal", "clothing", "cutlery", "money").contains(word.key());
    }

    private static boolean singular(String word) {
        return !word.endsWith("s") && !Set.of("fish", "sheep", "deer", "people", "children", "furniture", "equipment", "fruit", "food").contains(word);
    }

    private static String plural(String word) {
        if (!singular(word) || !word.matches("[a-z]+")) return null;
        if (Set.of("mouse", "goose", "man", "woman", "child", "person", "tooth", "foot", "ox", "bus", "leaf", "knife", "wolf", "shelf").contains(word)) return null;
        if (word.endsWith("f") || word.endsWith("fe") || word.endsWith("o")) return null;
        if (word.matches(".*[^aeiou]y")) return word.substring(0, word.length() - 1) + "ies";
        if (word.matches(".*(?:ch|sh|x|z)$")) return word + "es";
        return word + "s";
    }

    private static String article(String word) {
        if (!singular(word) || word.matches("(?:u|eu|one|hon|hour|herb|heir).*")) return null;
        return word.matches("[aeio].*") ? "an" : "a";
    }

    private static String demonstrative(String key) {
        return switch (key) { case "this" -> "Đây"; case "that" -> "Kia"; default -> "Nó"; };
    }

    private static String capitalize(String value) { return Character.toUpperCase(value.charAt(0)) + value.substring(1); }

    private static String key(String value) { return value.strip().replaceFirst("[.!?]$", "").toLowerCase(Locale.ROOT).replace('’', '\''); }
}
