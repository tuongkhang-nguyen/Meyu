package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

record GameDeck(GameDeck.Mode mode, List<GameDeck.Question> questions, List<Lesson.Card> cards,
                List<Lesson.Card> introCards, boolean legacy) {
    enum Mode {
        FARM, LISTEN_PICTURE, PICTURE_WORD, MEANING_WORD, TRUE_FALSE, SAY_IT, SENTENCE_FRAME, RELAY;

        boolean usesPictures() {
            return this == LISTEN_PICTURE || this == PICTURE_WORD || this == TRUE_FALSE || this == SAY_IT || this == RELAY;
        }

        int minimumCards(int choiceCount) {
            return switch (this) {
                case SAY_IT -> 1;
                case TRUE_FALSE -> 2;
                case RELAY -> 4;
                default -> choiceCount;
            };
        }
    }

    record Entry(String word, String picture, String meaning) {}

    record Question(String prompt, String answer, String answerWord, List<String> options,
                    Map<String, String> labels, String clue, Map<String, Lesson.Picture> pictures,
                    Lesson.Picture cluePicture, Map<String, String> listenWords,
                    String answerMeaning, String answerPrompt, Lesson.Picture answerPicture) {
        RoomView.Round view(String roundId, UUID attemptId, int number, boolean review) {
            return new RoomView.Round(roundId, attemptId, number, options, labels, clue, pictures, cluePicture,
                listenWords, review);
        }

        String wordForChoice(String choice) {
            if (listenWords != null) {
                return listenWords.get(choice);
            }
            return labels == null ? choice : labels.get(choice);
        }

        boolean includesImage(String id, boolean revealed) {
            return isImage(cluePicture, id) ||
                (pictures != null && pictures.values().stream().anyMatch(picture -> isImage(picture, id))) ||
                (revealed && isImage(answerPicture, id));
        }

        private static boolean isImage(Lesson.Picture picture, String id) {
            return picture != null && picture.kind() == Lesson.PictureKind.UPLOAD && picture.value().equals(id);
        }
    }

    private record Term(String id, Lesson.Card card) {}

    private static final List<String> TRUE_FALSE_OPTIONS = List.of("true", "false");
    static final String SPEAKING_SUCCESS = "spoken-ok";

    private static final List<Lesson.Card> FARM_CARDS = List.of(
        farmCard("duck", "Vịt", "a2", "Touch the duck!"),
        farmCard("cow", "Bò", "a3", "Touch the cow!"),
        farmCard("pig", "Heo", "a4", "Touch the pig!"));
    private static final GameDeck FARM = new GameDeck(Mode.FARM, List.of(
        farmQuestion("Touch the duck!", "duck", List.of("duck", "cow", "pig")),
        farmQuestion("Touch the cow!", "cow", List.of("pig", "duck", "cow")),
        farmQuestion("Touch the pig!", "pig", List.of("cow", "pig", "duck"))), FARM_CARDS, FARM_CARDS, false);

    static GameDeck prepare(Mode mode, List<Entry> entries) {
        if (mode == null || mode == Mode.FARM) {
            return FARM;
        }
        int choiceCount = mode == Mode.RELAY ? 2 : 3;
        int minimumCards = mode.minimumCards(choiceCount);
        if (minimumCards < 3 && (entries == null || entries.size() < minimumCards)) {
            throw new RoomError(BAD_REQUEST, "NOT_ENOUGH_CARDS");
        }
        if (entries == null || entries.size() < minimumCards || entries.size() > 10) {
            throw new RoomError(BAD_REQUEST, "VOCABULARY_SIZE");
        }
        var cards = new ArrayList<Lesson.Card>();
        for (Entry entry : entries) {
            if (entry == null) {
                throw new RoomError(BAD_REQUEST, "VOCABULARY_WORD");
            }
            Lesson.Picture picture = mode.usesPictures()
                ? new Lesson.Picture(Lesson.PictureKind.EMOJI, entry.picture()) : null;
            cards.add(new Lesson.Card(entry.word(), mode == Mode.MEANING_WORD ? entry.meaning() : null, picture, ""));
        }
        try {
            var draft = LessonDecks.normalize(new Lesson.Draft("Bộ từ vựng", "", cards));
            LessonDecks.validate(draft, mode, choiceCount, Lesson.Picture::value);
            return build(mode, choiceCount, draft.cards(), true);
        } catch (Lesson.Invalid error) {
            throw new RoomError(BAD_REQUEST, error.issues.getFirst().code());
        }
    }

    static GameDeck build(Mode mode, int choiceCount, List<Lesson.Card> cards, boolean legacy) {
        if (mode == Mode.TRUE_FALSE) {
            return new GameDeck(mode, trueFalseQuestions(cards), List.copyOf(cards), List.copyOf(cards), legacy);
        }
        if (mode == Mode.SAY_IT) {
            return new GameDeck(mode, cards.stream().map(GameDeck::sayItQuestion).toList(),
                List.copyOf(cards), List.copyOf(cards), legacy);
        }
        if (mode == Mode.RELAY) {
            List<Lesson.Card> targets = List.copyOf(cards.subList(2, cards.size()));
            var terms = termsFor(targets);
            return new GameDeck(mode,
                terms.stream().map(term -> question(mode, 2, terms, term, false, List.of())).toList(),
                targets, List.copyOf(cards), legacy);
        }
        var terms = termsFor(cards);
        if (legacy) {
            Collections.shuffle(terms);
        }
        return new GameDeck(mode, terms.stream().map(term -> question(mode, choiceCount, terms, term, legacy, List.of())).toList(),
            terms.stream().map(Term::card).toList(), List.copyOf(cards), legacy);
    }

    Question review(int cardIndex) {
        Question original = questions.get(cardIndex);
        if (mode == Mode.SAY_IT) {
            return original;
        }
        if (mode == Mode.TRUE_FALSE) {
            return trueFalseQuestion(cards, cardIndex, original.answer().equals("false"));
        }
        if (mode == Mode.FARM) {
            var options = new ArrayList<>(original.options());
            Collections.shuffle(options);
            if (options.equals(original.options())) Collections.rotate(options, 1);
            return farmQuestion(original.prompt(), original.answer(), List.copyOf(options));
        }
        var terms = termsFor(cards);
        var previousWords = original.options().stream().map(original::wordForChoice).toList();
        return question(mode, original.options().size(), terms, terms.get(cardIndex), legacy, previousWords);
    }

    private static ArrayList<Term> termsFor(List<Lesson.Card> cards) {
        return new ArrayList<>(cards.stream().map(card -> new Term(UUID.randomUUID().toString(), card)).toList());
    }

    private static Lesson.Card farmCard(String word, String meaning, String animal, String prompt) {
        return new Lesson.Card(word, meaning, new Lesson.Picture(Lesson.PictureKind.ANIMAL, animal), prompt);
    }

    private static Question farmQuestion(String prompt, String answer, List<String> options) {
        return new Question(prompt, answer, answer, options, null, null, null, null, null, null, prompt, null);
    }

    private static List<Question> trueFalseQuestions(List<Lesson.Card> cards) {
        int matches = Math.ceilDiv(cards.size(), 2);
        var flags = new ArrayList<>(Collections.nCopies(matches, true));
        flags.addAll(Collections.nCopies(cards.size() - matches, false));
        Collections.shuffle(flags);

        var questions = new ArrayList<Question>();
        for (int index = 0; index < cards.size(); index++) {
            questions.add(trueFalseQuestion(cards, index, flags.get(index)));
        }
        return List.copyOf(questions);
    }

    private static Question trueFalseQuestion(List<Lesson.Card> cards, int cardIndex, boolean matches) {
        Lesson.Card card = cards.get(cardIndex);
        String displayedWord = card.word();
        if (!matches) {
            int otherIndex = ThreadLocalRandom.current().nextInt(cards.size() - 1);
            displayedWord = cards.get(otherIndex >= cardIndex ? otherIndex + 1 : otherIndex).word();
        }
        String prompt = "Does this picture match “" + displayedWord + "”?";
        return new Question(prompt, Boolean.toString(matches), card.word(), TRUE_FALSE_OPTIONS, null,
            displayedWord, null, card.picture(), null, optionalText(card.meaning()),
            optionalText(card.readPrompt()), card.picture());
    }

    private static Question sayItQuestion(Lesson.Card card) {
        return new Question(card.word(), SPEAKING_SUCCESS, card.word(), List.of(), null,
            card.word(), null, card.picture(), null, optionalText(card.meaning()),
            optionalText(card.readPrompt()), card.picture());
    }

    private static Question question(Mode mode, int choiceCount, List<Term> terms, Term target, boolean legacy,
                                     List<String> previousWords) {
        List<Term> alternatives = new ArrayList<>(terms);
        alternatives.remove(target);
        Collections.shuffle(alternatives);
        List<Term> options = new ArrayList<>(alternatives.subList(0, choiceCount - 1));
        options.add(target);
        Collections.shuffle(options);
        if (options.stream().map(option -> option.card().word()).toList().equals(previousWords)) {
            Collections.rotate(options, 1);
        }

        var labels = new HashMap<String, String>();
        var pictures = new HashMap<String, Lesson.Picture>();
        var listenWords = new HashMap<String, String>();
        for (Term option : options) {
            if (mode == Mode.LISTEN_PICTURE || mode == Mode.RELAY) {
                pictures.put(option.id(), option.card().picture());
                listenWords.put(option.id(), option.card().word());
                if (legacy) {
                    labels.put(option.id(), option.card().picture().value());
                }
            } else {
                labels.put(option.id(), option.card().word());
            }
        }

        Lesson.Card card = target.card();
        String answerPrompt = optionalText(card.readPrompt());
        String clue = switch (mode) {
            case MEANING_WORD -> card.meaning();
            case SENTENCE_FRAME -> card.readPrompt();
            default -> null;
        };
        if (mode == Mode.SENTENCE_FRAME) {
            answerPrompt = card.readPrompt().replace("___", card.word());
        }
        String prompt = (mode == Mode.LISTEN_PICTURE || mode == Mode.SENTENCE_FRAME) && answerPrompt != null
            ? answerPrompt : card.word();
        if (mode == Mode.RELAY) {
            prompt = "Find “" + card.word() + "”.";
        }
        Lesson.Picture cluePicture = mode == Mode.PICTURE_WORD ? card.picture() : null;
        if (legacy && cluePicture != null) {
            clue = cluePicture.value();
        }
        return new Question(prompt, target.id(), card.word(),
            options.stream().map(Term::id).toList(), labels.isEmpty() ? null : Map.copyOf(labels), clue,
            pictures.isEmpty() ? null : Map.copyOf(pictures), cluePicture,
            listenWords.isEmpty() ? null : Map.copyOf(listenWords),
            optionalText(card.meaning()), answerPrompt, card.picture());
    }

    private static String optionalText(String text) {
        return text == null || text.isEmpty() ? null : text;
    }
}
