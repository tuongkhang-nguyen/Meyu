package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.regex.Pattern;

/** A child the teacher created. Stars earned in class are kept here and only shopping in the child's space spends them. */
record Pupil(UUID id, String name, String note, String gender, boolean archived, int earned, int games, UUID revision,
             Instant createdAt, State state) {
    /** What the child looks like and owns. Every change is checked against KidPrices before it is saved. */
    record State(Map<String, String> look, List<String> owned, List<String> rooms, Map<String, String> walls,
                 String pal, Map<String, String> petAcc, String wish, int spent) {}

    static final String AVATAR_PREFIX = "kid:";
    private static final int MAX_STARS = 10_000_000;
    private static final Pattern KEY = Pattern.compile("[A-Za-z][A-Za-z0-9_-]{0,31}");
    private static final Pattern VALUE = Pattern.compile("#[0-9a-fA-F]{6}|[A-Za-z0-9_-]{0,32}");
    private static final Pattern ITEM = Pattern.compile("[A-Za-z0-9#:_-]{1,48}");

    int wallet() { return earned - state.spent(); }

    /** Without the teacher's private note. */
    Pupil forChild() { return new Pupil(id, name, "", gender, archived, earned, games, revision, createdAt, state); }

    /** The look as one word without spaces, so it travels everywhere an animal id does. */
    String avatar() {
        var text = new StringBuilder(AVATAR_PREFIX);
        new TreeMap<>(state.look()).forEach((part, value) -> text.append(part).append('=').append(value.replace('#', '~')).append(';'));
        return text.toString();
    }

    Pupil earn(int stars, int finished) {
        return new Pupil(id, name, note, gender, archived, Math.min(MAX_STARS, earned + stars), games + finished, revision, createdAt, state);
    }

    static Pupil validate(Pupil pupil) {
        if (pupil == null || pupil.id() == null || pupil.revision() == null || pupil.createdAt() == null || pupil.name() == null
            || pupil.earned() < 0 || pupil.earned() > MAX_STARS || pupil.games() < 0) throw invalid();
        String name = RoomService.normalizeName(pupil.name());
        String note = pupil.note() == null ? "" : pupil.note().strip();
        if (note.length() > 60 || note.codePoints().anyMatch(cp -> Character.isISOControl(cp) || cp == 0x2028 || cp == 0x2029)) throw invalid();
        String gender = pupil.gender() == null ? "" : pupil.gender();
        if (!List.of("", "girl", "boy").contains(gender)) throw invalid();
        var state = validate(pupil.state());
        if (state.spent() > pupil.earned()) throw new RoomError(BAD_REQUEST, "PUPIL_STARS");
        return new Pupil(pupil.id(), name, note, gender, pupil.archived(), pupil.earned(), pupil.games(), pupil.revision(), pupil.createdAt(), state);
    }

    private static State validate(State state) {
        if (state == null || state.spent() < 0) throw invalid();
        return new State(parts(state.look(), 40), items(state.owned(), 600), items(state.rooms(), 60), parts(state.walls(), 60),
            value(state.pal()), parts(state.petAcc(), 60), state.wish() == null || state.wish().isEmpty() ? "" : item(state.wish()), state.spent());
    }

    private static Map<String, String> parts(Map<String, String> source, int limit) {
        if (source == null || source.size() > limit) throw invalid();
        source.forEach((key, text) -> {
            if (key == null || !KEY.matcher(key).matches() || text == null) throw invalid();
            value(text);
        });
        return Map.copyOf(source);
    }

    private static List<String> items(List<String> source, int limit) {
        if (source == null || source.size() > limit) throw invalid();
        source.forEach(Pupil::item);
        return source.stream().distinct().toList();
    }

    private static String item(String id) {
        if (id == null || !ITEM.matcher(id).matches()) throw invalid();
        return id;
    }

    private static String value(String text) {
        if (text == null) return "";
        if (!VALUE.matcher(text).matches()) throw invalid();
        return text;
    }

    private static RoomError invalid() { return new RoomError(BAD_REQUEST, "PUPIL_INVALID"); }
}
