package com.littleenglishquest;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

final class SentenceBuilder {
    enum Kind { FILL, ORDER }
    record Settings(Kind kind, List<UUID> omit, List<UUID> include) {
        Settings(Kind kind, List<UUID> omit) { this(kind, omit, null); }
        Kind mode() { return kind == null ? Kind.FILL : kind; }
    }
    record Item(UUID id, String sentence, String meaning, String frame, String word, List<String> grammarOptions,
                boolean automatic, String topic, boolean explicit, String hint) {
        Item(UUID id, String sentence, String meaning, String frame, String word, List<String> grammarOptions,
             boolean automatic, String topic, boolean explicit) {
            this(id, sentence, meaning, frame, word, grammarOptions, automatic, topic, explicit, "");
        }
        Item withBlank(SentencePatterns.Blank blank) {
            return new Item(id, sentence, meaning, blank.frame(), blank.word(), blank.options(), automatic, blank.topic(), explicit, hint);
        }
    }
    record Preview(List<Item> fill, List<Item> order, int completeCount, int meaningCount, int translatedBlankCount,
                   List<UUID> defaultFill, List<UUID> defaultOrder) {}
    private static final Pattern BLANK = Pattern.compile("_{3,}|…|\\.{3}");
    private static final Pattern CLAUSE = Pattern.compile("(?i)(?:(?:i|you|he|she|it|we|they|this|that|these|those|there)|"
        + "(?:(?:a|an|the|my|your|his|her|our|their) [a-z]+)) (?:am|is|are|was|were|have|has|had|can|cannot|like|likes|see|sees|want|wants|need|needs|eat|eats|live|lives|play|plays|go|goes|wear|wears) .+|what is (?:this|that|it|your name)|how old are you");
    // Only patterns with a fixed word order and no optional positions qualify for ordering.
    private static final Pattern ORDERABLE = Pattern.compile("(?:this|that|it) is (?:my|your|his|her|our|their|a|an|the) [a-z]+|"
        + "(?:i|you|we|they) (?:like|have|see) (?:my |a |an |the )?[a-z]+|i am (?:a |an )?[a-z]+|my name is [a-z]+|what is (?:this|that|it|your name)|how old are you");
    private static final Pattern OBJECT_NAME = Pattern.compile("(?i)((?:it is|it\u0027s) (?:a|an) )([a-z]+)([.!]?)");
    private static final Pattern VI_QUESTION = Pattern.compile("(?iu)\\b(?:bao nhiêu|mấy tuổi|là ai|là gì|cái gì|tên gì|tên là gì|phải không)\\b|[?？]");
    private static final Map<String, String> FAMILY = Map.ofEntries(
        Map.entry("mum", "mẹ"), Map.entry("mom", "mẹ"), Map.entry("mother", "mẹ"),
        Map.entry("dad", "bố"), Map.entry("father", "bố"), Map.entry("sister", "chị hoặc em gái"),
        Map.entry("brother", "anh hoặc em trai"), Map.entry("grandma", "bà"), Map.entry("grandpa", "ông")
    );

    static Preview preview(List<Curriculum.Row> sentences, List<Curriculum.Row> grammar, List<Curriculum.Row> vocabulary,
                           java.util.Set<Curriculum.Ref> selected) {
        return preview(sentences, grammar, vocabulary, selected, null);
    }

    static Preview preview(List<Curriculum.Row> sentences, List<Curriculum.Row> grammar, List<Curriculum.Row> vocabulary,
                           java.util.Set<Curriculum.Ref> selected, Map<UUID, Curriculum.Ref> references) {
        var items = new LinkedHashMap<String, Item>();
        var applicableGrammar = grammar.stream().filter(row -> selected.stream().noneMatch(ref -> ref.table().equals("Grammar")) ||
            selected.contains(new Curriculum.Ref("Grammar", row.get("grammar_code")))).toList();
        var usableVocabulary = vocabulary.stream().filter(row -> selected.stream().noneMatch(ref -> ref.table().equals("Vocabulary")) ||
            selected.contains(new Curriculum.Ref("Vocabulary", row.get("vocabulary_code")))).toList();
        var rules = new SentencePatterns(applicableGrammar, usableVocabulary);
        var context = new LinkedHashMap<String, Curriculum.Row>();
        var ambiguous = new java.util.HashSet<String>();
        var unorderable = new java.util.HashSet<String>();
        var aliases = new LinkedHashMap<UUID, java.util.Set<String>>();
        var hints = new LinkedHashMap<String, String>();
        var authoredOptions = new LinkedHashMap<String, List<String>>();
        var peersByGrammar = new LinkedHashMap<String, List<Item>>();
        var byGrammar = new LinkedHashMap<String, Curriculum.Row>();
        grammar.forEach(row -> byGrammar.put(row.get("grammar_code"), row));
        for (var row : sentences) {
            if (!selected.isEmpty() && selected.stream().anyMatch(ref -> ref.table().equals("Sentences")) &&
                !selected.contains(new Curriculum.Ref("Sentences", row.get("sentence_code")))) continue;
            var parsed = SentenceNormalizer.prompt(row.get("prompt"));
            String prompt = parsed.text();
            String answer = english(row.get("answer"));
            String accepted = row.get("accepted_answers");
            String frame = frame(prompt);
            boolean explicit = frame.contains("___");
            var related = byGrammar.get(row.get("grammar_code"));
            String sentence;
            String word = null;
            if (explicit) {
                if (frame.indexOf("___") != frame.lastIndexOf("___") || answer.isBlank()) continue;
                String[] sides = frame.split("___", -1);
                String stem = answer.replaceFirst("[.!?]$", "");
                String suffix = sides[1].replaceFirst("[.!?]$", "");
                if (stem.toLowerCase(Locale.ROOT).startsWith(sides[0].toLowerCase(Locale.ROOT)) &&
                    stem.toLowerCase(Locale.ROOT).endsWith(suffix.toLowerCase(Locale.ROOT)) && stem.length() > sides[0].length() + suffix.length()) {
                    word = stem.substring(sides[0].length(), stem.length() - suffix.length()).strip();
                    sentence = answer;
                } else {
                    if (complete(answer)) continue;
                    word = answer;
                    sentence = frame.replace("___", answer);
                }
            } else {
                sentence = complete(answer) ? answer : (!prompt.endsWith("?") || answer.isBlank()) ? prompt : "";
                for (String template : patterns(related)) {
                    String placeholder = frame(template);
                    String match = blankWord(sentence, placeholder);
                    if (match != null) { frame = placeholder; word = match; break; }
                }
                var object = OBJECT_NAME.matcher(sentence);
                if (word == null && object.matches()) {
                    word = object.group(2);
                    frame = object.group(1) + "___" + object.group(3);
                }
                var candidates = usableVocabulary.stream().map(item -> clean(item.get("word"))).filter(candidate -> !candidate.isBlank())
                    .distinct().filter(candidate -> {
                        var match = occurrence(candidate).matcher(sentence);
                        return match.find() && !match.find();
                    }).toList();
                if (word == null && candidates.size() == 1) {
                    word = candidates.getFirst();
                    frame = occurrence(word).matcher(sentence).replaceFirst("___");
                }
            }
            if (word != null && !word.matches("[A-Za-z]+(?:[-\u0027 ][A-Za-z]+)*")) word = null;
            String chosenWord = word;
            String identity = englishKey(sentence);
            UUID id = UUID.nameUUIDFromBytes(identity.getBytes(StandardCharsets.UTF_8));
            var alternativeWords = aliases.computeIfAbsent(id, ignored -> new java.util.HashSet<>());
            var canonicalTokens = comparableTokens(sentence);
            for (String alias : accepted.split("[|;/\\r\\n]+")) {
                if (alias.isBlank() || englishKey(alias).equals(identity)) continue;
                if (comparableTokens(alias).equals(canonicalTokens)) unorderable.add(identity);
                String aliasWord = blankWord(english(alias), frame);
                if (aliasWord != null) alternativeWords.add(englishKey(aliasWord));
                if (!complete(english(alias)) || chosenWord != null && englishKey(alias).equals(englishKey(chosenWord)))
                    alternativeWords.add(englishKey(alias));
            }
            if (!parsed.options().isEmpty()) authoredOptions.put(identity, parsed.options());
            var options = rules.grammarOptions(word, related);
            add(items, ambiguous, sentence, answerMeaning(row.get("meaning"), sentence.endsWith("?")), frame, word, options, false,
                row.get("grammar_code"), explicit);
            if (references != null && items.containsKey(identity)) references.putIfAbsent(id,
                related != null ? new Curriculum.Ref("Grammar", related.get("grammar_code"))
                    : new Curriculum.Ref("Sentences", row.get("sentence_code")));
            if (related != null) context.putIfAbsent(identity, related);
            if (!identity.equals(englishKey(prompt)) && prompt.endsWith("?") && !prompt.contains("___")) hints.putIfAbsent(identity, prompt);
            if (items.containsKey(identity)) peersByGrammar.computeIfAbsent(row.get("grammar_code"), ignored -> new ArrayList<>()).add(items.get(identity));
        }
        boolean family = grammar.stream().filter(row -> selected.stream().noneMatch(ref -> ref.table().equals("Grammar")) ||
            selected.contains(new Curriculum.Ref("Grammar", row.get("grammar_code")))).anyMatch(row ->
            patterns(row).stream().anyMatch(pattern -> englishKey(frame(pattern)).replace(" ", "").equals("thisismy___")));
        for (var row : vocabulary) {
            if (selected.stream().anyMatch(ref -> ref.table().equals("Vocabulary")) &&
                !selected.contains(new Curriculum.Ref("Vocabulary", row.get("vocabulary_code")))) continue;
            String word = key(row.get("word"));
            if (family && FAMILY.containsKey(word)) {
                String sentence = "This is my " + word + ".";
                if (!items.containsKey(englishKey(sentence)))
                    add(items, ambiguous, sentence, "Đây là " + FAMILY.get(word) + " của con.", "This is my ___.", word, List.of(), true, "possession", false);
            }
        }
        for (var row : grammar) {
            if (selected.stream().anyMatch(ref -> ref.table().equals("Grammar")) &&
                !selected.contains(new Curriculum.Ref("Grammar", row.get("grammar_code")))) continue;
            String example = english(row.get("example"));
            add(items, ambiguous, example, "", "", null, List.of(), false, row.get("grammar_code"), false);
            var item = items.get(englishKey(example));
            if (references != null && item != null)
                references.putIfAbsent(item.id(), new Curriculum.Ref("Grammar", row.get("grammar_code")));
            context.putIfAbsent(englishKey(example), row);
        }
        var seeds = items.entrySet().stream().filter(entry -> !ambiguous.contains(entry.getKey()))
            .map(entry -> entry.getValue().sentence()).toList();
        for (var generated : rules.expand(seeds)) {
            var existing = items.get(englishKey(generated.sentence()));
            if (existing == null) {
                add(items, ambiguous, generated.sentence(), generated.meaning(), "", null, List.of(), true, generated.topic(), false);
            } else if (existing.meaning().isBlank()) {
                items.put(englishKey(existing.sentence()), new Item(existing.id(), existing.sentence(), generated.meaning(),
                    existing.frame(), existing.word(), existing.grammarOptions(), existing.automatic(), existing.topic(), existing.explicit()));
            }
        }
        var valid = items.entrySet().stream().map(entry -> {
            var item = entry.getValue();
            return ambiguous.contains(entry.getKey()) ? new Item(item.id(), item.sentence(), "", item.frame(), item.word(),
                item.grammarOptions(), item.automatic(), item.topic(), item.explicit()) : item;
        }).toList();
        var candidates = new ArrayList<Item>();
        var owners = new LinkedHashMap<String, String>();
        for (Item seed : valid) {
            String owner = SentenceNormalizer.owner(englishKey(seed.sentence()));
            if (owner != null) {
                var original = occurrence(owner).matcher(seed.sentence());
                if (original.find()) owners.putIfAbsent(ownerKey(owner), original.group());
            }
        }
        for (Item item : valid) {
            if (item.meaning().isBlank()) continue;
            String identity = englishKey(item.sentence());
            var related = context.get(identity);
            var variants = rules.blanks(item.sentence(), identity, related);
            var sourceOptions = authoredOptions.getOrDefault(identity, List.of());
            if (item.explicit()) {
                var matching = variants.stream().filter(blank -> englishKey(item.frame()).equals(englishKey(blank.frame()))).findFirst();
                var chosen = matching.map(item::withBlank).orElse(item);
                candidates.add(new Item(item.id(), item.sentence(), item.meaning(), item.frame(), item.word(),
                    combinedOptions(item, chosen.grammarOptions(), sourceOptions, owners, peersByGrammar),
                    item.automatic(), chosen.topic(), true));
                continue;
            }
            String owner = SentenceNormalizer.owner(identity);
            candidates.addAll(inferred(item, owner, owners.values(), "ownership"));
            var possession = Pattern.compile("(?:it|this|that) is (mine|yours|his|hers|ours|theirs)|(?:these|those|they) are (mine|yours|his|hers|ours|theirs)").matcher(identity);
            if (possession.matches()) {
                String word = possession.group(1) != null ? possession.group(1) : possession.group(2);
                candidates.addAll(inferred(item, word, rules.grammarOptions(word, related), "ownership"));
            }
            String action = SentenceNormalizer.replaceable(identity);
            if (action != null) {
                var options = valid.stream().map(peer -> SentenceNormalizer.replaceable(englishKey(peer.sentence())))
                    .filter(java.util.Objects::nonNull).toList();
                candidates.addAll(inferred(item, action, options, "invitation"));
            }
            variants.stream().map(item::withBlank).forEach(candidates::add);
            if (item.word() != null) candidates.add(item);
        }
        var translated = candidates.stream().filter(item -> item.word() != null).toList();
        var byQuestion = new LinkedHashMap<String, Item>();
        var chosen = new java.util.HashSet<UUID>();
        var conflicting = new java.util.HashSet<String>();
        var answers = new LinkedHashMap<String, String>();
        for (Item item : translated) {
            String signature = questionKey(item);
            String previous = answers.putIfAbsent(signature, key(item.word()));
            if (previous != null && !previous.equals(key(item.word()))) conflicting.add(signature);
        }
        var safe = translated.stream().filter(item -> !conflicting.contains(questionKey(item))).toList();
        for (Item item : safe) {
            String signature = questionKey(item);
            var options = alternatives(item, safe, aliases.getOrDefault(item.id(), java.util.Set.of()), 3);
            if (!byQuestion.containsKey(signature) && !options.isEmpty() && chosen.add(item.id())) {
                // Keep the validated alternatives, even when their source question is excluded or uses a different blank.
                byQuestion.put(signature, new Item(item.id(), item.sentence(), item.meaning(), item.frame(), item.word(),
                    options, item.automatic(), item.topic(), item.explicit()));
            }
        }
        var fill = List.copyOf(byQuestion.values());
        var order = valid.stream().filter(item -> !unorderable.contains(englishKey(item.sentence()))).filter(item -> ORDERABLE.matcher(englishKey(item.sentence())).matches() ||
            rules.orderable(englishKey(item.sentence()), item.sentence(), item.meaning()) ||
            genericOrder(item, context.get(englishKey(item.sentence()))) ||
            SentenceNormalizer.orderable(item.sentence(), englishKey(item.sentence()), item.meaning().isBlank()
                ? hints.getOrDefault(englishKey(item.sentence()), "") : item.meaning()))
            .map(item -> new Item(item.id(), item.sentence(), item.meaning(), item.frame(), item.word(), item.grammarOptions(),
                item.automatic(), item.topic(), item.explicit(), hints.getOrDefault(englishKey(item.sentence()), ""))).toList();
        return new Preview(fill, order, valid.size(), (int) valid.stream().filter(item -> !item.meaning().isBlank()).count(),
            (int) translated.stream().map(Item::id).distinct().count(), defaults(fill), defaults(order));
    }

    private static List<String> comparableTokens(String sentence) {
        return SentenceNormalizer.tokens(englishKey(sentence)).stream().sorted().toList();
    }

    private static String ownerKey(String word) {
        return englishKey(word).replaceFirst("^(?:mom|mother)\\u0027s$", "mum\u0027s")
            .replaceFirst("^father\\u0027s$", "dad\u0027s").replaceFirst("^grandmother\\u0027s$", "grandma\u0027s")
            .replaceFirst("^grandfather\\u0027s$", "grandpa\u0027s");
    }

    private static List<Item> inferred(Item item, String word, java.util.Collection<String> options, String topic) {
        if (word == null) return List.of();
        var variants = new ArrayList<SentencePatterns.Blank>();
        SentencePatterns.addBlank(variants, item.sentence(), word, options.stream()
            .filter(value -> !ownerKey(value).equals(ownerKey(word))).toList(), topic);
        return variants.stream().map(item::withBlank).toList();
    }

    private static List<String> combinedOptions(Item item, List<String> options, List<String> authored,
                                                Map<String, String> owners, Map<String, List<Item>> peers) {
        var result = new java.util.LinkedHashSet<>(options);
        if (item.word() == null) return options;
        String word = englishKey(item.word());
        if (authored.stream().anyMatch(value -> englishKey(value).equals(word))) result.addAll(authored);
        if (word.equals(SentenceNormalizer.owner(englishKey(item.sentence())))) {
            owners.values().stream().filter(value -> !ownerKey(value).equals(ownerKey(word))).forEach(result::add);
        }
        String action = SentenceNormalizer.replaceable(englishKey(item.sentence()));
        if (word.equals(action)) {
            peers.getOrDefault(item.topic(), List.of()).stream().map(peer -> SentenceNormalizer.replaceable(englishKey(peer.sentence())))
                .filter(java.util.Objects::nonNull).forEach(result::add);
        }
        return List.copyOf(result);
    }

    private static boolean genericOrder(Item item, Curriculum.Row related) {
        if (related == null || item.sentence().endsWith("?")) return false;
        String sentence = englishKey(item.sentence());
        boolean attested = englishKey(related.get("example")).equals(sentence) || patterns(related).stream()
            .anyMatch(template -> blankWord(item.sentence(), frame(template)) != null);
        return attested && sentence.matches("(?:i|you|he|she|we|they) (?:want|wants|play|plays|wear|wears|need|needs) (?:a |an |my |the )?[a-z]+");
    }

    private static String questionKey(Item item) { return englishKey(item.frame()) + "\n" + semanticMeaning(item.meaning()); }

    private static List<UUID> defaults(List<Item> items) {
        var remaining = new ArrayList<>(items);
        var result = new ArrayList<UUID>();
        var topics = new LinkedHashMap<String, Integer>();
        var words = new LinkedHashMap<String, Integer>();
        while (!remaining.isEmpty() && result.size() < 10) {
            var next = remaining.stream().min(java.util.Comparator
                .comparingInt((Item item) -> topics.getOrDefault(item.topic(), 0) + 2 * words.getOrDefault(target(item), 0)
                    + (item.automatic() ? 2 : 0) + Math.max(0, item.sentence().split(" ").length - 6)))
                .orElseThrow();
            result.add(next.id());
            topics.merge(next.topic(), 1, Integer::sum);
            words.merge(target(next), 1, Integer::sum);
            remaining.remove(next);
        }
        return List.copyOf(result);
    }

    private static String target(Item item) { return item.word() == null ? englishKey(item.sentence()) : key(item.word()); }

    private static Pattern occurrence(String word) {
        return Pattern.compile("(?i)(?<![A-Za-z])" + Pattern.quote(word) + "(?![A-Za-z])");
    }

    private static void add(Map<String, Item> items, java.util.Set<String> ambiguous, String sentence, String meaning, String frame, String word, List<String> grammarOptions, boolean automatic, String topic, boolean explicit) {
        sentence = clean(sentence);
        meaning = clean(meaning);
        if (!complete(sentence)) return;
        if (!sentence.matches(".*[.!?]$")) sentence += ".";
        String id = englishKey(sentence);
        if (word != null && !frame.matches(".*[.!?]$")) frame += ".";
        var current = new Item(UUID.nameUUIDFromBytes(id.getBytes(StandardCharsets.UTF_8)), sentence, meaning, frame, word, grammarOptions, automatic, topic, explicit);
        var previous = items.putIfAbsent(id, current);
        if (previous != null && !meaning.isBlank()) {
            if (!previous.explicit() && current.explicit() && (previous.meaning().isBlank() || semanticMeaning(previous.meaning()).equals(semanticMeaning(meaning)))) items.put(id, current);
            else if (previous.meaning().isBlank()) items.put(id, new Item(previous.id(), previous.sentence(), meaning,
                previous.frame(), previous.word(), previous.grammarOptions(), previous.automatic(), previous.topic(), previous.explicit()));
            else if (!semanticMeaning(previous.meaning()).equals(semanticMeaning(meaning))) ambiguous.add(id);
        }
    }

    private static List<String> alternatives(Item item, List<Item> pool, java.util.Set<String> aliases, int count) {
        if (item.word() == null || item.meaning().isBlank()) return List.of();
        var used = new java.util.HashSet<String>();
        var meanings = new java.util.HashSet<String>();
        used.add(key(item.word()));
        meanings.add(semanticMeaning(item.meaning()));
        var peers = pool.stream().filter(other -> other.word() != null && !other.meaning().isBlank() &&
            englishKey(other.frame()).equals(englishKey(item.frame())))
            .filter(other -> !used.contains(key(other.word())) && meanings.add(semanticMeaning(other.meaning())))
            .map(Item::word);
        return java.util.stream.Stream.concat(item.grammarOptions().stream(), peers)
            .filter(word -> !aliases.contains(englishKey(word)) && !englishKey(word).equals(englishKey(item.word())))
            .filter(word -> used.add(key(word))).limit(count).toList();
    }

    static GameDeck.Question question(Item item, List<Item> pool, Kind kind, int count) {
        var labels = new LinkedHashMap<String, String>();
        List<String> options = new ArrayList<>();
        List<String> words = kind == Kind.FILL ? new ArrayList<>(List.of(item.word()))
            : SentenceNormalizer.tokens(item.sentence());
        if (kind == Kind.FILL) words.addAll(item.grammarOptions().stream().limit(Math.clamp(count, 2, 4) - 1).toList());
        if (words.size() < 2) return null;
        for (String word : words) {
            String id = (kind == Kind.ORDER ? "token-" : "fill-") + UUID.randomUUID();
            options.add(id);
            labels.put(id, word);
        }
        String answer = kind == Kind.FILL ? options.getFirst() : String.join(".", options);
        String clue = kind == Kind.FILL ? item.frame() + "\n" + item.meaning() : item.meaning().isBlank() ? item.hint() : item.meaning();
        return new GameDeck.Question(item.sentence(), answer, kind == Kind.FILL ? item.word() : item.sentence(),
            List.copyOf(options), Map.copyOf(labels), clue, null, null, null, item.meaning(), item.sentence(), null);
    }

    static boolean ordered(List<String> options) { return !options.isEmpty() && options.getFirst().startsWith("token-"); }
    static boolean generated(List<String> options) { return ordered(options) || !options.isEmpty() && options.getFirst().startsWith("fill-"); }

    static String canonicalChoice(GameDeck.Question question, String choice) {
        var tokens = List.of(choice.split("\\.", -1));
        if (tokens.size() != question.options().size() || !new java.util.HashSet<>(tokens).equals(new java.util.HashSet<>(question.options()))) return null;
        var ids = new LinkedHashMap<String, java.util.ArrayDeque<String>>();
        for (String id : question.answer().split("\\.")) ids.computeIfAbsent(key(question.labels().get(id)), unused -> new java.util.ArrayDeque<>()).add(id);
        return String.join(".", tokens.stream().map(id -> ids.get(key(question.labels().get(id))).removeFirst()).toList());
    }

    private static boolean complete(String sentence) {
        if (!SentenceNormalizer.tokenized(sentence)) return false;
        String normalized = englishKey(sentence);
        if (sentence.endsWith("?")) return SentenceRuleRegistry.recognizableQuestion(normalized) || SentenceNormalizer.complete(sentence, normalized);
        return CLAUSE.matcher(normalized).matches() || SentenceNormalizer.complete(sentence, normalized) || normalized.matches("good (?:morning|afternoon|evening|night)|see you later|thank you|nice to meet you|(?:i|you|he|she|we|they) (?:do|does) not like .+");
    }

    static String normalizedEnglish(String sentence) { return englishKey(sentence); }

    private static String answerMeaning(String value, boolean question) {
        String meaning = clean(value);
        if (question) return meaning.endsWith("?") || meaning.endsWith("？") ? meaning : "";
        int boundary = meaning.replace('？', '?').indexOf('?');
        if (boundary >= 0) meaning = meaning.substring(boundary + 1).strip();
        return VI_QUESTION.matcher(meaning).find() ? "" : meaning;
    }

    private static List<String> patterns(Curriculum.Row row) {
        if (row == null) return List.of();
        return java.util.Arrays.stream(english(row.get("pattern")).split("/")).map(String::strip).toList();
    }

    private static String frame(String value) {
        return BLANK.matcher(english(value)).replaceAll("___").replaceAll("(?<=[A-Za-z])___", " ___");
    }

    private static String blankWord(String sentence, String frame) {
        if (!frame.contains("___") || frame.indexOf("___") != frame.lastIndexOf("___")) return null;
        String[] sides = frame.split("___", -1);
        String stem = sentence.replaceFirst("[.!?]$", "");
        String suffix = sides[1].replaceFirst("[.!?]$", "");
        if (!stem.toLowerCase(Locale.ROOT).startsWith(sides[0].toLowerCase(Locale.ROOT)) ||
            !stem.toLowerCase(Locale.ROOT).endsWith(suffix.toLowerCase(Locale.ROOT)) || stem.length() <= sides[0].length() + suffix.length())
            return null;
        return stem.substring(sides[0].length(), stem.length() - suffix.length()).strip();
    }

    private static String english(String text) { return SentenceNormalizer.display(text); }
    private static String englishKey(String text) { return SentenceNormalizer.normalized(text); }
    private static String clean(String text) { return text.strip().replaceAll("\\s+", " "); }
    private static String key(String text) { return clean(text).replaceFirst("[.!?]$", "").toLowerCase(Locale.ROOT); }
    private static String semanticMeaning(String text) { return key(text).replace("bố", "cha").replace("ba của", "cha của").replace("má của", "mẹ của"); }
}
