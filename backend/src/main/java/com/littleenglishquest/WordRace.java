package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.IntStream;

final class WordRace {
    enum Type { PICTURE_WORD, LISTEN_PICTURE, MEANING_WORD, MISSING_LETTERS, TRUE_FALSE, SENTENCE_FRAME }
    enum Mode { VOCABULARY, MIXED, CUSTOM }
    enum Gameplay { CLASSIC, ADVENTURE }
    static final Settings DEFAULT = new Settings(Mode.MIXED, null);
    static final Settings PICTURE_ONLY = new Settings(Mode.CUSTOM, Set.of(Type.PICTURE_WORD));

    static int length(Integer requested) {
        int length = requested == null ? 10 : requested;
        if (length != 0 && length != 5 && length != 10 && length != 15)
            throw new RoomError(BAD_REQUEST, "INVALID_GAME_SETTINGS");
        return length;
    }

    record Settings(Mode mode, Set<Type> types, Gameplay gameplay) {
        Settings(Mode mode, Set<Type> types) { this(mode, types, Gameplay.CLASSIC); }

        Settings {
            if (gameplay == null) gameplay = Gameplay.CLASSIC;
        }

        Set<Type> enabled() {
            return switch (mode == null ? Mode.MIXED : mode) {
                case MIXED -> EnumSet.allOf(Type.class);
                case VOCABULARY -> EnumSet.of(Type.PICTURE_WORD, Type.LISTEN_PICTURE, Type.MEANING_WORD);
                case CUSTOM -> types == null ? Set.of() : types;
            };
        }
    }

    record Item(UUID id, Type type, String wordKey, String topic, GameDeck.Question question, Lesson.Card card,
                String sourceRef) {}
    record ReviewItem(String roundId, UUID questionId, Type type) {}
    record Source(String curriculum, String unit, UUID lessonId, Map<String, Curriculum.Ref> vocabulary,
                  Map<UUID, Curriculum.Ref> sentences) {
        Source {
            vocabulary = Map.copyOf(vocabulary);
            sentences = Map.copyOf(sentences);
        }

        static Source lesson(UUID lessonId) { return new Source(null, null, lessonId, Map.of(), Map.of()); }
    }

    record Pool(Settings settings, List<Item> items, Source source) {
        Pool(Settings settings, List<Item> items) { this(settings, items, null); }

        Map<Type, Integer> counts() {
            var counts = new EnumMap<Type, Integer>(Type.class);
            items.forEach(item -> counts.merge(item.type(), 1, Integer::sum));
            return Map.copyOf(counts);
        }

        List<Integer> order(int limit) {
            var enabled = settings.enabled();
            if (enabled.isEmpty()) throw new RoomError(BAD_REQUEST, "RACE_SELECT_TYPES");
            var remaining = new ArrayList<>(IntStream.range(0, items.size()).filter(i -> enabled.contains(items.get(i).type())).boxed().toList());
            if (remaining.isEmpty()) throw new RoomError(BAD_REQUEST, "RACE_NO_QUESTIONS");
            Collections.shuffle(remaining);
            var result = new ArrayList<Integer>();
            var words = new HashMap<String, Integer>();
            var types = new EnumMap<Type, Integer>(Type.class);
            var topics = new HashMap<String, Integer>();
            var truth = new HashMap<String, Integer>();
            while (!remaining.isEmpty() && (limit == 0 || result.size() < limit)) {
                Item last = result.isEmpty() ? null : items.get(result.getLast());
                int chosen = remaining.stream().min(Comparator
                    .comparingInt((Integer index) -> {
                        Item item = items.get(index);
                        return last == null ? 0 : (last.wordKey().equals(item.wordKey()) ? 2 : 0) + (last.type() == item.type() ? 1 : 0);
                    })
                    .thenComparingInt(index -> types.getOrDefault(items.get(index).type(), 0))
                    .thenComparingInt(index -> items.get(index).type() == Type.TRUE_FALSE ? truth.getOrDefault(items.get(index).question().answer(), 0) : 0)
                    .thenComparingInt(index -> words.getOrDefault(items.get(index).wordKey(), 0))
                    .thenComparingInt(index -> topics.getOrDefault(items.get(index).topic(), 0))
                    .thenComparingInt(index -> last == null ? challenge(items.get(index).type())
                        : challenge(last.type()) == challenge(items.get(index).type()) ? 1 : 0)
                ).orElseThrow();
                remaining.remove(Integer.valueOf(chosen));
                result.add(chosen);
                Item item = items.get(chosen);
                words.merge(item.wordKey(), 1, Integer::sum);
                types.merge(item.type(), 1, Integer::sum);
                topics.merge(item.topic(), 1, Integer::sum);
                if (item.type() == Type.TRUE_FALSE) truth.merge(item.question().answer(), 1, Integer::sum);
            }
            return List.copyOf(result);
        }
    }

    private static int challenge(Type type) {
        return type == Type.MISSING_LETTERS || type == Type.SENTENCE_FRAME ? 1 : 0;
    }

    static GameDeck build(List<Lesson.Card> cards, List<Lesson.Card> source, int choiceCount, Settings settings,
                          List<SentenceBuilder.Item> sentences) {
        var knownWords = new HashSet<String>();
        var vocabulary = cards.stream().filter(card -> !card.word().isBlank() && knownWords.add(LessonDecks.key(card.word()))).toList();
        var terms = GameDeck.termsFor(vocabulary);
        var pictures = terms.stream().filter(term -> term.card().picture() != null
            && term.card().picture().kind() != Lesson.PictureKind.PLACEHOLDER).toList();
        var meanings = new HashSet<String>();
        var translations = terms.stream().filter(term -> term.card().meaning() != null && !term.card().meaning().isBlank()
            && meanings.add(LessonDecks.key(term.card().meaning()))).toList();
        int choices = Math.clamp(choiceCount == 0 ? 4 : choiceCount, 2, 4);
        var items = new ArrayList<Item>();
        addChoices(items, Type.PICTURE_WORD, terms, pictures, choices);
        addChoices(items, Type.LISTEN_PICTURE, pictures, pictures, choices);
        addChoices(items, Type.MEANING_WORD, translations, translations, choices);
        if (pictures.size() >= 2) {
            var pictureCards = pictures.stream().map(GameDeck.Term::card).toList();
            var statements = GameDeck.trueFalseQuestions(pictureCards);
            for (int i = 0; i < statements.size(); i++) add(items, Type.TRUE_FALSE, pictureCards.get(i), statements.get(i));
        }
        for (var card : vocabulary) {
            if (!MissingLetters.validWord(card.word())) continue;
            add(items, Type.MISSING_LETTERS, card, spelling(card, -1));
        }
        var seenSentences = new HashSet<String>();
        for (var sentence : sentences) {
            if (sentence.meaning().isBlank() || !seenSentences.add(LessonDecks.key(sentence.frame()) + "|" + LessonDecks.key(sentence.meaning()))) continue;
            var question = SentenceBuilder.question(sentence, sentences, SentenceBuilder.Kind.FILL, choices);
            if (question != null) items.add(new Item(UUID.randomUUID(), Type.SENTENCE_FRAME, LessonDecks.key(sentence.word()),
                sentence.topic() == null ? "" : sentence.topic(), question,
                new Lesson.Card(sentence.word(), sentence.meaning(), null, sentence.sentence()), sentence.id().toString()));
        }
        var pool = new Pool(settings, List.copyOf(items));
        return new GameDeck(GameDeck.Mode.WORD_RACE, items.stream().map(Item::question).toList(), items.stream().map(Item::card).toList(),
            List.copyOf(cards), false, null, List.copyOf(source), null, Map.of(), null, Map.of(), false, null, null, pool);
    }

    private static void addChoices(List<Item> items, Type type, List<GameDeck.Term> options, List<GameDeck.Term> targets, int choices) {
        if (options.size() < 2) return;
        for (var target : targets) {
            if (type == Type.LISTEN_PICTURE) {
                var opaque = GameDeck.termsFor(options.stream().map(GameDeck.Term::card).toList());
                add(items, type, target.card(), GameDeck.question(GameDeck.Mode.LISTEN_PICTURE,
                    Math.min(choices, opaque.size()), opaque, opaque.get(options.indexOf(target)), false));
            } else {
                add(items, type, target.card(),
                    GameDeck.question(GameDeck.Mode.valueOf(type.name()), Math.min(choices, options.size()), options, target, false));
            }
        }
    }

    static GameDeck.Question spelling(Lesson.Card card, int previousBlank) {
        var puzzle = MissingLetters.create(card.word(), MissingLetters.Difficulty.EASY, previousBlank);
        var hintPicture = card.picture() != null && card.picture().kind() != Lesson.PictureKind.PLACEHOLDER ? card.picture() : null;
        return new GameDeck.Question(card.word(), puzzle.cells().get(puzzle.blanks().getFirst()), card.word(),
            puzzle.options(), null, String.join("", puzzle.masked()), null, hintPicture, null, card.meaning(), card.word(), card.picture());
    }

    private static void add(List<Item> items, Type type, Lesson.Card card, GameDeck.Question question) {
        String key = LessonDecks.key(card.word());
        items.add(new Item(UUID.randomUUID(), type, key, "", question, card, key));
    }
}
