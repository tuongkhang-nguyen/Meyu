package com.littleenglishquest;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

final class SentenceNormalizer {
    private static final String WORD = "[a-z0-9]+(?:['-][a-z0-9]+)*";
    private static final Pattern TOKENIZED = Pattern.compile("(?i)" + WORD + "(?:,? " + WORD + "){1,15}[.!?]?");
    private static final Pattern HINT = Pattern.compile("\\s+\\(([^()]*)\\)\\s*([.!?])?$");
    private static final String SUBJECT = "(?:i|you|he|she|it|we|they|there|people|(?:the|this|that|these|those|a|an|my|your|his|her|our|their) [a-z]+(?: [a-z]+){0,2}|[a-z]+)";
    private static final String AUX = "(?:am|is|are|was|were|have|has|had|do|does|did|can|could|shall|should|will|would|must)";
    private static final String FINITE = "(?:" + AUX + "|like|likes|play|plays|played|go|goes|went|wear|wears|need|needs|want|wants|say|said|see|sees|saw|eat|eats|ate|live|lives|ran|rang|watch|watches|listen|listens|used|turned|took|clapped|swam)";
    private static final Pattern STATEMENT = Pattern.compile("(?:(?:last (?:night|year|week)|yesterday|today|tomorrow|this morning) )?" + SUBJECT + " (?:usually |always |never |sometimes |rarely )?" + FINITE + " .+");
    private static final Pattern QUESTION = Pattern.compile("(?:(?:what|where|who|why|when|how(?: old| much| many| often)?|whose(?: [a-z]+)?) )?" + AUX + " " + SUBJECT + "(?: .+)?");
    private static final Pattern REPLY = Pattern.compile("(?:yes|no) (?:i|you|he|she|it|we|they) " + AUX + "(?: not)?");
    private static final Pattern IMPERATIVE = Pattern.compile("(?:let's|go|turn|give|find|look|listen|put|take|make|open|close) .+");
    private static final Pattern POSSESSIVE = Pattern.compile("(?:(?:this|that|it) is )?(?:(?:my|his|her|your|our|their) )?([a-z]+'s) ([a-z]+(?: [a-z]+){0,2})");
    private static final Pattern NUMBER_PAIR = Pattern.compile("(?:one [a-z]+) (?:two|three|four|five|six|seven|eight|nine|ten) [a-z]+");

    record Prompt(String text, List<String> options) {}

    static Prompt prompt(String value) {
        String text = display(value).replaceFirst("(?i)^choose\\s*:\\s*", "");
        var hint = HINT.matcher(text);
        if (!hint.find()) return new Prompt(text, List.of());
        String content = hint.group(1).strip();
        if (!content.matches("(?i)[a-z' -]+(?:\\s*/\\s*[a-z' -]+)*")) return new Prompt(text, List.of());
        String before = text.substring(0, hint.start());
        if (hint.group(2) != null && !before.matches(".*[.!?]$")) before += hint.group(2);
        return new Prompt(before, content.contains("/") ? java.util.Arrays.stream(content.split("/")).map(String::strip).toList() : List.of());
    }

    static boolean tokenized(String value) { return TOKENIZED.matcher(value).matches(); }

    static boolean complete(String text, String normalized) {
        if (text.endsWith("?")) return QUESTION.matcher(normalized).matches();
        return STATEMENT.matcher(normalized).matches() || REPLY.matcher(normalized).matches() || IMPERATIVE.matcher(normalized).matches()
            || POSSESSIVE.matcher(normalized).matches() || NUMBER_PAIR.matcher(normalized).matches()
            || normalized.matches("because " + SUBJECT + " " + FINITE + " .+|when " + SUBJECT + " (?:was|were) [a-z]+ing " + SUBJECT + " " + FINITE + "(?: .+)?");
    }

    static boolean orderable(String text, String normalized, String meaning) {
        var tokens = tokens(text);
        if (tokens.size() < 2 || tokens.size() > 12 || tokens.stream().distinct().count() < 2) return false;
        if (!complete(text, normalized)) return false;
        if (REPLY.matcher(normalized).matches()) return !meaning.isBlank();
        if (NUMBER_PAIR.matcher(normalized).matches()) return false;
        var possession = POSSESSIVE.matcher(normalized);
        if (possession.matches() && !normalized.contains(" is ")) return tokens.size() <= 4;
        return !meaning.isBlank();
    }

    static String owner(String normalized) {
        var match = POSSESSIVE.matcher(normalized);
        return match.matches() ? match.group(1) : null;
    }

    static String replaceable(String normalized) {
        if (normalized.startsWith("let's ")) return normalized.substring(6).split(" ")[0];
        return null;
    }

    static List<String> tokens(String sentence) {
        var result = new ArrayList<String>();
        for (String part : sentence.replaceFirst("[.!?]$", "").split(" ")) result.add(part.replaceFirst(",$", ""));
        return List.copyOf(result);
    }

    static String display(String value) { return value.strip().replaceAll("\\s+", " ").replace('’', '\'').replace('‘', '\''); }

    static String normalized(String value) {
        return display(value).replaceFirst("[.!?]$", "").toLowerCase(Locale.ROOT).replace(",", "")
            .replaceAll("\\b(i)'m\\b", "$1 am")
            .replaceAll("\\b(i|you|he|she|it|we|they)'ll\\b", "$1 will")
            .replaceAll("\\b(i|you|we|they)'ve\\b", "$1 have")
            .replaceAll("\\b(i|you|he|she|we|they)'d(?= like\\b)", "$1 would")
            .replaceAll("\\b(you|we|they)'re\\b", "$1 are")
            .replaceAll("\\b(he|she|it)'s(?= got\\b)", "$1 has")
            .replaceAll("\\b(it|this|that|he|she|there|what|where|who|name)'s\\b", "$1 is")
            .replaceAll("\\bcan't\\b|\\bcannot\\b", "can not")
            .replaceAll("\\bwon't\\b", "will not")
            .replaceAll("\\b(do|does|did|am|is|are|was|were|have|has|had|can|could|should|would)n't\\b", "$1 not");
    }
}
