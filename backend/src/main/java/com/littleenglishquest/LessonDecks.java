package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

@Service
class LessonDecks {
    private static final int MAX_CARDS = 30;
    private static final Set<String> ANIMALS = Set.of("a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8");
    private static final Pattern GRAPHEME = Pattern.compile("\\X");
    private static final Pattern SPACES = Pattern.compile("(?U)\\s+");
    private final LessonImages images;

    LessonDecks(LessonImages images) {
        this.images = images;
    }

    Lesson.Draft draft(Lesson.Draft input) {
        Lesson.Draft draft = normalize(input);
        List<Lesson.Issue> issues = new ArrayList<>();
        for (int i = 0; i < draft.cards().size(); i++) {
            Lesson.Picture picture = draft.cards().get(i).picture();
            if (picture != null && picture.kind() == Lesson.PictureKind.UPLOAD) {
                try {
                    images.get(UUID.fromString(picture.value()));
                } catch (RoomError error) {
                    issues.add(new Lesson.Issue(i, "picture", error.code));
                }
            }
        }
        check(issues);
        return draft;
    }

    GameDeck build(Lesson.Draft draft, GameDeck.Mode mode, int choiceCount) {
        validate(draft, mode, choiceCount, picture -> picture.kind() == Lesson.PictureKind.UPLOAD
            ? images.fingerprint(UUID.fromString(picture.value())) : picture.value());
        return GameDeck.build(mode, choiceCount, draft.cards(), false);
    }

    static Lesson.Draft normalize(Lesson.Draft input) {
        if (input == null || input.cards() == null || input.cards().size() > MAX_CARDS) {
            throw new RoomError(BAD_REQUEST, "LESSON_SIZE");
        }
        List<Lesson.Issue> issues = new ArrayList<>();
        String name = text(input.name(), 100, null, "name", "LESSON_NAME", issues);
        String note = text(input.note(), 500, null, "note", "LESSON_NOTE", issues);
        List<Lesson.Card> cards = new ArrayList<>();
        for (int i = 0; i < input.cards().size(); i++) {
            Lesson.Card card = input.cards().get(i);
            if (card == null) {
                issues.add(new Lesson.Issue(i, "word", "VOCABULARY_WORD"));
                continue;
            }
            String word = text(card.word(), 100, i, "word", "VOCABULARY_WORD", issues);
            String meaning = text(card.meaning(), 160, i, "meaning", "VOCABULARY_MEANING", issues);
            String prompt = text(card.readPrompt(), 240, i, "readPrompt", "READ_PROMPT", issues);
            Lesson.Picture picture = picture(card.picture(), i, issues);
            cards.add(new Lesson.Card(word, meaning, picture, prompt));
        }
        check(issues);
        return new Lesson.Draft(name, note, List.copyOf(cards));
    }

    static void validate(Lesson.Draft draft, GameDeck.Mode mode, int choiceCount,
                         Function<Lesson.Picture, String> fingerprint) {
        if (mode == null || mode == GameDeck.Mode.FARM ||
            (mode == GameDeck.Mode.RELAY && choiceCount != 2) ||
            (mode != GameDeck.Mode.SAY_IT && choiceCount != 2 && choiceCount != 3)) {
            throw new RoomError(BAD_REQUEST, "INVALID_GAME_SETTINGS");
        }
        List<Lesson.Issue> issues = new ArrayList<>();
        if (draft.name().isEmpty()) {
            issues.add(new Lesson.Issue(null, "name", "REQUIRED_NAME"));
        }
        if (draft.cards().size() < mode.minimumCards(choiceCount)) {
            issues.add(new Lesson.Issue(null, "cards", mode == GameDeck.Mode.RELAY ? "RELAY_NEEDS_CARDS" : "NOT_ENOUGH_CARDS"));
        }
        Map<String, Integer> words = new HashMap<>();
        Map<String, Integer> cues = new HashMap<>();
        Map<String, Integer> prompts = new HashMap<>();
        for (int i = 0; i < draft.cards().size(); i++) {
            Lesson.Card card = draft.cards().get(i);
            if (card.word().isEmpty()) {
                issues.add(new Lesson.Issue(i, "word", "REQUIRED_WORD"));
            } else {
                duplicate(words, key(card.word()), i, "word", "DUPLICATE_WORD", issues);
            }
            if (mode.usesPictures()) {
                if (card.picture() == null) {
                    issues.add(new Lesson.Issue(i, "picture", "REQUIRED_PICTURE"));
                } else {
                    String imageKey = card.picture().kind() + ":" + fingerprint.apply(card.picture());
                    duplicate(cues, imageKey.replace("\uFE0E", "").replace("\uFE0F", ""),
                        i, "picture", "DUPLICATE_PICTURE", issues);
                }
            } else if (mode == GameDeck.Mode.MEANING_WORD) {
                if (card.meaning().isEmpty()) {
                    issues.add(new Lesson.Issue(i, "meaning", "REQUIRED_MEANING"));
                } else {
                    duplicate(cues, key(card.meaning()), i, "meaning", "DUPLICATE_MEANING", issues);
                }
            }
            if (mode == GameDeck.Mode.LISTEN_PICTURE) {
                String prompt = card.readPrompt().isEmpty() ? card.word() : card.readPrompt();
                if (!prompt.isEmpty()) {
                    duplicate(prompts, key(prompt), i, "readPrompt", "DUPLICATE_PROMPT", issues);
                }
            }
            if (mode == GameDeck.Mode.SENTENCE_FRAME) {
                int blank = card.readPrompt().indexOf("___");
                if (blank < 0 || blank != card.readPrompt().lastIndexOf("___")) {
                    issues.add(new Lesson.Issue(i, "readPrompt", "SENTENCE_FRAME_BLANK"));
                }
            }
        }
        check(issues);
    }

    private static Lesson.Picture picture(Lesson.Picture picture, int index, List<Lesson.Issue> issues) {
        if (picture == null) {
            return null;
        }
        String value = picture.value() == null ? "" : picture.value().strip();
        boolean valid = picture.kind() != null && switch (picture.kind()) {
            case ANIMAL -> ANIMALS.contains(value);
            case EMOJI -> value.length() <= 32 && GRAPHEME.matcher(value).matches() &&
                value.codePoints().anyMatch(cp -> Character.getType(cp) == Character.OTHER_SYMBOL);
            case UPLOAD -> isUuid(value);
        };
        if (valid) {
            return new Lesson.Picture(picture.kind(), value);
        }
        issues.add(new Lesson.Issue(index, "picture", "VOCABULARY_PICTURE"));
        return null;
    }

    private static boolean isUuid(String value) {
        try {
            return UUID.fromString(value).toString().equals(value);
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    private static String text(String source, int limit, Integer index, String field, String code,
                               List<Lesson.Issue> issues) {
        if (source == null) {
            return "";
        }
        String value = Normalizer.normalize(source.strip(), Normalizer.Form.NFC);
        if (value.length() > limit || value.codePoints().anyMatch(
            cp -> (Character.isISOControl(cp) && !(field.equals("note") && (cp == '\n' || cp == '\r' || cp == '\t')))
                || cp == 0x2028 || cp == 0x2029)) {
            issues.add(new Lesson.Issue(index, field, code));
        }
        return SPACES.matcher(value).matches() ? "" : value;
    }

    private static String key(String value) {
        return SPACES.matcher(value.toLowerCase(Locale.ROOT)).replaceAll(" ").strip();
    }

    private static void duplicate(Map<String, Integer> seen, String value, int index, String field, String code,
                                  List<Lesson.Issue> issues) {
        Integer first = seen.putIfAbsent(value, index);
        if (first != null) {
            issues.add(new Lesson.Issue(first, field, code));
            issues.add(new Lesson.Issue(index, field, code));
        }
    }

    private static void check(List<Lesson.Issue> issues) {
        if (!issues.isEmpty()) {
            throw new Lesson.Invalid(issues.stream().distinct().toList());
        }
    }
}
