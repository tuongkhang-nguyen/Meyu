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
    static final int MAX_CARDS = 200;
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

    GameDeck sentenceGame(Lesson.Draft draft, int choiceCount, SentenceBuilder.Settings settings) {
        if (settings == null || settings.mode() == SentenceBuilder.Kind.FILL) {
            return build(draft, GameDeck.Mode.SENTENCE_FRAME, choiceCount);
        }
        var rows = draft.cards().stream().map(card -> new Curriculum.Row(java.util.Map.of(
            "prompt", card.readPrompt(), "answer", card.word()), List.of())).toList();
        var questions = SentenceBuilder.preview(rows, List.of(), List.of(), java.util.Set.of()).order().stream()
            .map(item -> SentenceBuilder.question(item, List.of(), SentenceBuilder.Kind.ORDER, 2)).toList();
        if (questions.isEmpty()) throw new RoomError(BAD_REQUEST, "SENTENCE_NO_QUESTIONS");
        return GameDeck.sentences(questions, draft.cards()).withSourceCards(draft.cards());
    }

    GameDeck build(Lesson.Draft draft, GameDeck.Mode mode, int choiceCount) {
        return build(draft, mode, choiceCount, null);
    }

    GameDeck build(Lesson.Draft draft, GameDeck.Mode mode, int choiceCount, MissingLetters.Settings settings) {
        return build(draft, mode, choiceCount, settings, false);
    }

    GameDeck build(Lesson.Draft draft, GameDeck.Mode mode, int choiceCount, MissingLetters.Settings settings,
                   boolean allowDefaultImages) {
        return build(draft, mode, choiceCount, settings, allowDefaultImages, null);
    }

    GameDeck build(Lesson.Draft draft, GameDeck.Mode mode, int choiceCount, MissingLetters.Settings settings,
                   boolean allowDefaultImages, VocabularyClassification.Preparation prepared) {
        var game = buildGame(draft, mode, choiceCount, settings, allowDefaultImages);
        if (mode == GameDeck.Mode.FIND_OBJECTS && (prepared == null || prepared.summary() == null)) {
            var input = prepared == null ? VocabularyClassification.lesson(draft) : prepared.input();
            prepared = new VocabularyClassification.Preparation(input, VocabularyClassification.classify(input));
        }
        return prepared == null ? game : game.withVocabulary(prepared);
    }

    private GameDeck buildGame(Lesson.Draft draft, GameDeck.Mode mode, int choiceCount, MissingLetters.Settings settings,
                               boolean allowDefaultImages) {
        return buildGame(draft, mode, choiceCount, settings, allowDefaultImages, null, List.of());
    }

    GameDeck race(Lesson.Draft draft, int choices, WordRace.Settings settings, List<SentenceBuilder.Item> sentences) {
        return buildGame(draft, GameDeck.Mode.WORD_RACE, choices, null, false, settings, sentences);
    }

    private GameDeck buildGame(Lesson.Draft draft, GameDeck.Mode mode, int choiceCount, MissingLetters.Settings settings,
                               boolean allowDefaultImages, WordRace.Settings race, List<SentenceBuilder.Item> sentences) {
        var source = draft.cards();
        if (mode == GameDeck.Mode.FIND_OBJECTS) {
            var words = new java.util.HashSet<String>();
            var fingerprints = new java.util.HashSet<String>();
            var playable = new ArrayList<Lesson.Card>();
            var analyses = new HashMap<String, MysteryImage.Analysis>();
            var objectImages = new HashMap<String, FindObjects.PreparedAsset>();
            long preparationStarted = System.nanoTime();
            for (var card : source) {
                var picture = card.picture();
                if (card.word().isBlank() || picture == null || picture.kind() != Lesson.PictureKind.UPLOAD) continue;
                var id = UUID.fromString(picture.value());
                var analysis = images.mysteryAnalysis(id);
                if (analysis == null) continue;
                String word = key(card.word());
                String fingerprint;
                try { fingerprint = images.fingerprint(id); }
                catch (RoomError unavailable) { continue; }
                if (words.contains(word) || !fingerprints.add(fingerprint)) continue;
                words.add(word);
                playable.add(card);
                analyses.put(picture.value(), analysis);
                var asset = images.objectImage(id, fingerprint, System.nanoTime() - preparationStarted < 2_000_000_000L);
                if (asset.key() != null) {
                    var size = images.objectImageSize(asset.key());
                    if (size != null) objectImages.put(picture.value(), new FindObjects.PreparedAsset(asset.key(), size));
                }
            }
            if (playable.size() < 2) throw new RoomError(BAD_REQUEST, "FIND_NEEDS_IMAGES");
            return GameDeck.build(mode, choiceCount, playable, false).withSourceCards(source)
                .withMysteryImages(analyses).withObjectImages(objectImages);
        }
        var cards = new ArrayList<Lesson.Card>(source.size());
        var raceImages = new java.util.HashSet<String>();
        for (int i = 0; i < source.size(); i++) {
            var card = source.get(i);
            var picture = card.picture();
            if (picture != null && picture.kind() == Lesson.PictureKind.UPLOAD) {
                try {
                    images.get(UUID.fromString(picture.value()));
                } catch (RoomError error) {
                    if (!"IMAGE_NOT_FOUND".equals(error.code)) throw error;
                    picture = null;
                }
            }
            if (mode == GameDeck.Mode.GUESS_PICTURE && (picture == null || picture.kind() == Lesson.PictureKind.PLACEHOLDER)) continue;
            if (mode == GameDeck.Mode.WORD_RACE && picture != null && picture.kind() != Lesson.PictureKind.PLACEHOLDER) {
                String fingerprint = picture.kind() == Lesson.PictureKind.UPLOAD
                    ? images.fingerprint(UUID.fromString(picture.value())) : picture.value();
                if (!raceImages.add(fingerprint)) picture = null;
            }
            if (picture == null && allowDefaultImages && mode != GameDeck.Mode.LUCKY_WHEEL && mode != GameDeck.Mode.WORD_RACE) {
                picture = new Lesson.Picture(Lesson.PictureKind.PLACEHOLDER, Integer.toString(i + 1));
            }
            cards.add(new Lesson.Card(card.word(), card.meaning(), picture, card.readPrompt()));
        }
        if (mode == GameDeck.Mode.LUCKY_WHEEL) {
            if (LuckyWheel.eligible(cards, LuckyWheel.Mode.WORD_CHALLENGE).size() < 2)
                throw new RoomError(BAD_REQUEST, "WHEEL_NEEDS_WORDS");
            return GameDeck.build(mode, choiceCount, cards, false).withSourceCards(source);
        }
        var playable = new Lesson.Draft(draft.name(), draft.note(), cards);
        if (mode == GameDeck.Mode.WORD_RACE) return race == null ? GameDeck.build(mode, choiceCount, cards, false).withSourceCards(source)
            : WordRace.build(cards, source, choiceCount, race, sentences);
        if (mode == GameDeck.Mode.MISSING_LETTERS) {
            var resolved = MissingLetters.Settings.resolve(settings, cards.size());
            validate(new Lesson.Draft(draft.name(), draft.note(), cards.subList(0, resolved.questionCount())), mode, choiceCount,
                Lesson.Picture::value, resolved.difficulty());
            return GameDeck.missingLetters(cards, resolved).withSourceCards(source).withDefaultImages(allowDefaultImages);
        }
        validate(playable, mode, choiceCount, picture -> picture.kind() == Lesson.PictureKind.UPLOAD
            ? images.fingerprint(UUID.fromString(picture.value())) : picture.value());
        var deck = GameDeck.build(mode, choiceCount, cards, false).withSourceCards(source).withDefaultImages(allowDefaultImages);
        if (mode != GameDeck.Mode.GUESS_PICTURE) return deck;
        var analyses = new HashMap<String, MysteryImage.Analysis>();
        for (Lesson.Card card : cards) {
            var picture = card.picture();
            if (picture.kind() == Lesson.PictureKind.UPLOAD) {
                analyses.computeIfAbsent(picture.value(), id -> images.mysteryAnalysis(UUID.fromString(id)));
            }
        }
        return deck.withMysteryImages(analyses);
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
        validate(draft, mode, choiceCount, fingerprint, null);
    }

    private static void validate(Lesson.Draft draft, GameDeck.Mode mode, int choiceCount,
                                 Function<Lesson.Picture, String> fingerprint, MissingLetters.Difficulty difficulty) {
        if (mode == null || mode == GameDeck.Mode.FARM ||
            (mode == GameDeck.Mode.RELAY && choiceCount != 2) ||
            (mode != GameDeck.Mode.SAY_IT && mode != GameDeck.Mode.MISSING_LETTERS && mode != GameDeck.Mode.GUESS_PICTURE
                && choiceCount != 2 && choiceCount != 3 && !(mode == GameDeck.Mode.SENTENCE_FRAME && choiceCount == 4))) {
            throw new RoomError(BAD_REQUEST, "INVALID_GAME_SETTINGS");
        }
        List<Lesson.Issue> issues = new ArrayList<>();
        if (draft.name().isEmpty()) {
            issues.add(new Lesson.Issue(null, "name", "REQUIRED_NAME"));
        }
        if (draft.cards().size() < mode.minimumCards(choiceCount)) {
            issues.add(new Lesson.Issue(null, "cards", mode == GameDeck.Mode.RELAY ? "RELAY_NEEDS_CARDS"
                : mode == GameDeck.Mode.GUESS_PICTURE ? "REQUIRED_PICTURE" : "NOT_ENOUGH_CARDS"));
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
                if (mode == GameDeck.Mode.MISSING_LETTERS && !MissingLetters.validWord(card.word())) {
                    issues.add(new Lesson.Issue(i, "word", "LETTERS_INVALID_WORD"));
                }
            }
            if (difficulty == MissingLetters.Difficulty.EASY && card.picture() == null) {
                issues.add(new Lesson.Issue(i, "picture", "REQUIRED_PICTURE"));
            }
            if (mode.usesPictures()) {
                if (card.picture() == null || mode == GameDeck.Mode.GUESS_PICTURE && card.picture().kind() == Lesson.PictureKind.PLACEHOLDER) {
                    issues.add(new Lesson.Issue(i, "picture", "REQUIRED_PICTURE"));
                } else if (mode != GameDeck.Mode.GUESS_PICTURE) {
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
            case PLACEHOLDER -> false;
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

    static String key(String value) {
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
