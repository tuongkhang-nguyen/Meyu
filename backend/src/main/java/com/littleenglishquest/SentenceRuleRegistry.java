package com.littleenglishquest;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

final class SentenceRuleRegistry {
    private enum Slot { NAME, AGE, BE, HAVE, CAN, LIKE, HABIT, PROGRESS }
    private record Rule(Slot slot, Pattern pattern, Pattern topic, String fallback) {
        Rule(Slot slot, String pattern, String topic, String fallback) {
            this(slot, Pattern.compile(pattern), Pattern.compile(topic), fallback);
        }
    }

    private static final String SUBJECT = "(i|you|he|she|we|they)";
    private static final String BE_SUBJECT = "(i|you|he|she|it|we|they|this|that|these|those)";
    private static final String TEXT = "([a-z][a-z -]{0,40})";
    private static final Map<String, String> SUBJECTS = Map.of("i", "Con", "you", "Bạn", "he", "Bạn nam ấy", "she", "Bạn nữ ấy",
        "it", "Nó", "we", "Chúng mình", "they", "Các bạn ấy");
    private static final Map<String, String> GREETINGS = Map.of(
        "good morning", "Chào buổi sáng.", "good afternoon", "Chào buổi chiều.", "good evening", "Chào buổi tối.",
        "good night", "Chúc ngủ ngon.", "see you later", "Hẹn gặp lại.", "thank you", "Cảm ơn bạn.",
        "nice to meet you", "Rất vui được gặp bạn."
    );
    private static final List<String> AGES = List.of("one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve");
    private static final List<Rule> RULES = List.of(
        new Rule(Slot.NAME, "(my name|your name|his name|her name) (is) ([a-z]+)", "what is your name|my name is|hỏi tên|introducing.*name", ""),
        new Rule(Slot.AGE, SUBJECT + " (am|are|is) " + TEXT, "how old|hỏi tuổi|years old", "i am"),
        new Rule(Slot.PROGRESS, SUBJECT + " (am|are|is) " + TEXT, "(?:am|is|are) [a-z]+ing|present continuous|hiện tại tiếp diễn", ""),
        new Rule(Slot.BE, BE_SUBJECT + " (am|are|is) " + TEXT, "to be|feeling|màu sắc|colou?r|tính từ|adjective|(?:am|are|is)\\s*/", ""),
        new Rule(Slot.HAVE, SUBJECT + " (have|has) " + TEXT, "\\b(?:have|has)\\b|sở hữu", ""),
        new Rule(Slot.CAN, SUBJECT + " (can not|can) " + TEXT, "\\bcan\\b|khả năng|abilit", "i can"),
        new Rule(Slot.LIKE, SUBJECT + " (do not like|does not like|like|likes) " + TEXT, "\\blike[s]?\\b|sở thích|hobb", "i like"),
        new Rule(Slot.HABIT, SUBJECT + " ([a-z]+) " + TEXT, "present simple|hiện tại đơn|every (?:day|morning|afternoon)", "")
    );
    private static final Pattern YES_NO = Pattern.compile("(can|am|is|are|do|does) " + BE_SUBJECT + " " + TEXT);
    private static final Pattern WH = Pattern.compile("(what|where|who) (am|is|are) (this|that|it|he|she|they|these|those|your name|my name|the [a-z]+)|how old (am|is|are) " + SUBJECT);
    private static final Pattern NAME_SOURCE = Pattern.compile("(?i)(?:my|your|his|her) name(?: is|'s|’s) ([a-z]+)[.!]?$");

    private final SentencePatterns vocabulary;
    private final List<String> evidence;
    private final List<String> patterns;
    private final List<String> standaloneQuestions;
    private final Map<String, String> names = new java.util.LinkedHashMap<>();

    SentenceRuleRegistry(SentencePatterns vocabulary, List<Curriculum.Row> grammar, List<Curriculum.Row> rows) {
        this.vocabulary = vocabulary;
        evidence = grammar.stream().map(row -> SentenceBuilder.normalizedEnglish(
            String.join(" ", row.get("pattern"), row.get("title"), row.get("explanation"), row.get("example")))).toList();
        standaloneQuestions = grammar.stream().map(row -> row.get("pattern").strip())
            .filter(pattern -> pattern.endsWith("?") && !pattern.contains("/")).toList();
        patterns = grammar.stream().flatMap(row -> java.util.Arrays.stream(row.get("pattern").split("/"))).map(String::strip).toList();
        rows.forEach(row -> rememberName(row.get("example")));
    }

    List<SentencePatterns.Candidate> expand(List<String> seeds) {
        seeds.forEach(this::rememberName);
        var results = new ArrayList<SentencePatterns.Candidate>();
        for (Rule rule : RULES) {
            if (!active(rule)) continue;
            var templates = new LinkedHashSet<String>();
            for (String seed : seeds) {
                String canonical = SentenceBuilder.normalizedEnglish(seed);
                var match = rule.pattern().matcher(canonical);
                if (match.matches() && meaning(rule.slot(), match.group(1), match.group(2), match.group(3)) != null)
                    templates.add(match.group(1) + " " + match.group(2));
            }
            for (String source : patterns) {
                if (source.endsWith("?")) continue;
                String template = SentenceBuilder.normalizedEnglish(source.replaceAll("(?:_{3,}|…|\\.{3})\\s*$", " placeholder"));
                var match = rule.pattern().matcher(template);
                if (match.matches() && match.group(3).equals("placeholder")) templates.add(match.group(1) + " " + match.group(2));
            }
            if (templates.isEmpty() && !rule.fallback().isBlank()) templates.add(rule.fallback());
            for (String template : templates) {
                var match = rule.pattern().matcher(template + " placeholder");
                if (!match.matches()) continue;
                String subject = match.group(1), verb = match.group(2);
                for (String word : alternatives(rule.slot())) {
                    String translation = meaning(rule.slot(), subject, verb, word);
                    if (translation != null) results.add(new SentencePatterns.Candidate(
                        capitalize(display(template)) + " " + (rule.slot() == Slot.NAME ? names.get(word) : word) + ".", translation + ".", topic(rule)));
                }
            }
        }
        if (has("chào|greet|good morning|good afternoon|good evening")) {
            GREETINGS.entrySet().stream().sorted(Map.Entry.comparingByKey())
                .filter(entry -> has(Pattern.quote(entry.getKey())) || seeds.stream().anyMatch(seed -> SentenceBuilder.normalizedEnglish(seed).equals(entry.getKey())))
                .forEach(entry -> results.add(new SentencePatterns.Candidate(capitalize(entry.getKey()) + ".", entry.getValue(), "greeting")));
        }
        for (String source : standaloneQuestions) {
            String normalized = SentenceBuilder.normalizedEnglish(source);
            if (!recognizableQuestion(normalized)) continue;
            String translation = questionMeaning(normalized);
            if (!translation.isBlank()) results.add(new SentencePatterns.Candidate(source, translation, "question"));
        }
        return results;
    }

    List<SentencePatterns.Blank> blanks(String sentence, String canonical) {
        var results = new ArrayList<SentencePatterns.Blank>();
        for (Rule rule : RULES) {
            var match = rule.pattern().matcher(canonical);
            if (!match.matches() || !active(rule) || meaning(rule.slot(), match.group(1), match.group(2), match.group(3)) == null) continue;
            String subject = match.group(1), verb = match.group(2);
            String answerMeaning = meaning(rule.slot(), subject, verb, match.group(3));
            var seenMeanings = new java.util.HashSet<String>();
            seenMeanings.add(answerMeaning.toLowerCase(java.util.Locale.ROOT));
            var options = alternatives(rule.slot()).stream().filter(word -> {
                String translation = meaning(rule.slot(), subject, verb, word);
                return translation != null && seenMeanings.add(translation.toLowerCase(java.util.Locale.ROOT));
            }).map(word -> rule.slot() == Slot.NAME ? names.get(word) : word).toList();
            if (has("personal pronoun|đại từ nhân xưng|(?:he|she|they)\\s*/") && SUBJECTS.containsKey(subject))
                SentencePatterns.addBlank(results, sentence, subject, List.of("I", "you", "he", "she", "we", "they"), "pronoun");
            SentencePatterns.addBlank(results, sentence, match.group(3), options, topic(rule));
            if (rule.slot() == Slot.BE || rule.slot() == Slot.AGE || rule.slot() == Slot.PROGRESS)
                SentencePatterns.addBlank(results, sentence, verb, List.of("am", "is", "are"), topic(rule));
            if (rule.slot() == Slot.HAVE)
                SentencePatterns.addBlank(results, sentence, verb, List.of("have", "has"), topic(rule));
        }
        return results;
    }

    String meaning(String canonical) {
        if (GREETINGS.containsKey(canonical)) return GREETINGS.get(canonical);
        for (Rule rule : RULES) {
            var match = rule.pattern().matcher(canonical);
            if (!match.matches() || !active(rule)) continue;
            String result = meaning(rule.slot(), match.group(1), match.group(2), match.group(3));
            if (result != null) return result;
        }
        return "";
    }

    String questionMeaning(String canonical) {
        var yes = YES_NO.matcher(canonical);
        if (yes.matches()) {
            String person = SUBJECTS.get(yes.group(2)), tail = yes.group(3);
            if (person == null) return "";
            String phrase = switch (yes.group(1)) {
                case "can" -> vocabulary.verb(tail) == null ? null : "có thể " + vocabulary.verb(tail);
                case "am", "is", "are" -> vocabulary.descriptor(tail);
                default -> null;
            };
            return phrase == null ? "" : person + " " + phrase + " không?";
        }
        var wh = WH.matcher(canonical);
        if (!wh.matches()) return "";
        if (wh.group(5) != null) return SUBJECTS.get(wh.group(5)) + " bao nhiêu tuổi?";
        if (wh.group(3).equals("your name") && wh.group(1).equals("what")) return "Bạn tên là gì?";
        return switch (canonical) {
            case "what is this" -> "Đây là cái gì?";
            case "what is that" -> "Kia là cái gì?";
            case "where is it" -> "Nó ở đâu?";
            case "who is she" -> "Bạn nữ ấy là ai?";
            case "who is he" -> "Bạn nam ấy là ai?";
            default -> "";
        };
    }

    static boolean recognizableQuestion(String canonical) {
        var yes = YES_NO.matcher(canonical);
        if (yes.matches()) {
            String verb = yes.group(1), subject = yes.group(2), rest = yes.group(3);
            if (List.of("am", "is", "are").contains(verb)) return verb.equals(be(subject));
            if (verb.equals("can")) return rest.matches("[a-z]+");
            return verb.equals(thirdPerson(subject) ? "does" : "do") && rest.matches("(?:like|have|play) [a-z]+");
        }
        var wh = WH.matcher(canonical);
        return wh.matches() && (wh.group(5) != null ? wh.group(4).equals(be(wh.group(5))) : wh.group(2).equals(be(wh.group(3))));
    }

    boolean orderable(String canonical, String display, String meaning) {
        if (display.endsWith("?")) return recognizableQuestion(canonical) && (canonical.split(" ").length <= 4 || !meaning.isBlank());
        if (GREETINGS.containsKey(canonical)) return true;
        for (Rule rule : RULES) {
            var match = rule.pattern().matcher(canonical);
            if (!match.matches()) continue;
            if (meaning(rule.slot(), match.group(1), match.group(2), match.group(3)) != null &&
                (canonical.split(" ").length <= 4 || !meaning.isBlank())) return true;
            if (rule.slot() == Slot.NAME || rule.slot() == Slot.CAN && match.group(3).matches("[a-z]+")) return true;
        }
        return false;
    }

    private List<String> alternatives(Slot slot) {
        return switch (slot) {
            case NAME -> List.copyOf(names.keySet());
            case AGE -> vocabulary.values().stream().filter(AGES::contains).toList();
            case BE -> vocabulary.values().stream().filter(word -> vocabulary.descriptor(word) != null).toList();
            case HAVE -> vocabulary.values().stream().map(vocabulary::possession).filter(value -> value != null).toList();
            case CAN -> vocabulary.values().stream().filter(word -> vocabulary.verb(word) != null).toList();
            case LIKE -> vocabulary.values().stream().map(vocabulary::preference).filter(value -> value != null).toList();
            case HABIT -> List.of("every day", "every morning", "every afternoon");
            case PROGRESS -> vocabulary.values().stream().map(vocabulary::progressive).filter(value -> value != null).toList();
        };
    }

    private String meaning(Slot slot, String subject, String verb, String word) {
        String person = SUBJECTS.get(subject);
        return switch (slot) {
            case NAME -> names.containsKey(word) ? switch (subject) {
                case "my name" -> "Tên con là " + names.get(word);
                case "your name" -> "Tên bạn là " + names.get(word);
                case "his name" -> "Tên bạn nam ấy là " + names.get(word);
                default -> "Tên bạn nữ ấy là " + names.get(word);
            } : null;
            case AGE -> verb.equals(be(subject)) && AGES.contains(word) ? person + " " + (AGES.indexOf(word) + 1) + " tuổi" : null;
            case BE -> person != null && verb.equals(be(subject)) && vocabulary.descriptor(word) != null
                ? person + " " + vocabulary.descriptor(word) : null;
            case HAVE -> verb.equals(thirdPerson(subject) ? "has" : "have") && vocabulary.objectPhrase(word) != null
                ? person + " có " + vocabulary.objectPhrase(word) : null;
            case CAN -> vocabulary.verb(word) != null ? person + (verb.equals("can") ? " có thể " : " không thể ") + vocabulary.verb(word) : null;
            case LIKE -> likeAgrees(subject, verb) && vocabulary.preferenceMeaning(word) != null
                ? person + (verb.contains("not") ? " không thích " : " thích ") + vocabulary.preferenceMeaning(word) : null;
            case HABIT -> {
                String action = vocabulary.finiteVerb(verb, thirdPerson(subject));
                String time = switch (word) {
                    case "every day" -> "mỗi ngày";
                    case "every morning" -> "mỗi sáng";
                    case "every afternoon" -> "mỗi chiều";
                    default -> null;
                };
                yield action == null || time == null ? null : person + " " + action + " " + time;
            }
            case PROGRESS -> verb.equals(be(subject)) && vocabulary.progressiveMeaning(word) != null
                ? person + " đang " + vocabulary.progressiveMeaning(word) : null;
        };
    }

    private boolean active(Rule rule) { return evidence.stream().anyMatch(text -> rule.topic().matcher(text).find()); }
    private boolean has(String expression) {
        var pattern = Pattern.compile(expression);
        return evidence.stream().anyMatch(text -> pattern.matcher(text).find());
    }
    private void rememberName(String value) {
        var match = NAME_SOURCE.matcher(value.strip());
        if (match.matches()) names.putIfAbsent(match.group(1).toLowerCase(java.util.Locale.ROOT), capitalize(match.group(1)));
    }
    private static String topic(Rule rule) { return rule.slot().name().toLowerCase(java.util.Locale.ROOT); }
    private static boolean thirdPerson(String subject) { return List.of("he", "she", "it").contains(subject); }
    private static boolean likeAgrees(String subject, String verb) {
        return thirdPerson(subject) ? List.of("likes", "does not like").contains(verb) : List.of("like", "do not like").contains(verb);
    }
    private static String be(String subject) {
        if (subject.equals("i")) return "am";
        return List.of("you", "we", "they", "these", "those").contains(subject) ? "are" : "is";
    }
    private static String display(String template) {
        return template.replace(" can not", " can\u0027t").replace(" do not like", " don\u0027t like")
            .replace(" does not like", " doesn\u0027t like");
    }
    private static String capitalize(String value) { return Character.toUpperCase(value.charAt(0)) + value.substring(1); }
}
