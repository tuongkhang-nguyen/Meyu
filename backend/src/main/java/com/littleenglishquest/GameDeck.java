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
                List<Lesson.Card> introCards, boolean legacy, MissingLetters.Settings lettersSettings,
                List<Lesson.Card> sourceCards, MysteryGame.Settings mysterySettings, Map<String, MysteryImage.Analysis> mysteryImages,
                FindObjects.Settings findSettings, Map<String, FindObjects.PreparedAsset> objectImages, boolean allowDefaultImages,
                VocabularyClassification.Preparation vocabulary, LuckyWheel.Settings wheelSettings, WordRace.Pool racePool) {
    GameDeck(Mode mode, List<Question> questions, List<Lesson.Card> cards, List<Lesson.Card> introCards, boolean legacy,
             MissingLetters.Settings lettersSettings, List<Lesson.Card> sourceCards, MysteryGame.Settings mysterySettings,
             Map<String, MysteryImage.Analysis> mysteryImages, FindObjects.Settings findSettings,
             Map<String, FindObjects.PreparedAsset> objectImages, boolean allowDefaultImages,
             VocabularyClassification.Preparation vocabulary, LuckyWheel.Settings wheelSettings) {
        this(mode, questions, cards, introCards, legacy, lettersSettings, sourceCards, mysterySettings, mysteryImages,
            findSettings, objectImages, allowDefaultImages, vocabulary, wheelSettings, null);
    }
    GameDeck(Mode mode, List<Question> questions, List<Lesson.Card> cards, List<Lesson.Card> introCards,
             boolean legacy, MissingLetters.Settings lettersSettings, List<Lesson.Card> sourceCards) {
        this(mode, questions, cards, introCards, legacy, lettersSettings, sourceCards, null, Map.of(), null, Map.of(), false, null, null);
    }
    GameDeck(Mode mode, List<Question> questions, List<Lesson.Card> cards, List<Lesson.Card> introCards, boolean legacy) {
        this(mode, questions, cards, introCards, legacy, null, introCards);
    }
    enum Mode {
        FARM, LISTEN_PICTURE, PICTURE_WORD, MEANING_WORD, TRUE_FALSE, SAY_IT, SENTENCE_FRAME, RELAY, MISSING_LETTERS,
        GUESS_PICTURE, FIND_OBJECTS, LUCKY_WHEEL, WORD_RACE;

        boolean usesPictures() {
            return this == LISTEN_PICTURE || this == PICTURE_WORD || this == TRUE_FALSE || this == SAY_IT || this == RELAY
                || this == GUESS_PICTURE || this == FIND_OBJECTS || this == WORD_RACE;
        }

        int minimumCards(int choiceCount) {
            return switch (this) {
                case SAY_IT, MISSING_LETTERS, GUESS_PICTURE -> 1;
                case TRUE_FALSE, FIND_OBJECTS, LUCKY_WHEEL, WORD_RACE -> 2;
                case RELAY -> 4;
                default -> choiceCount;
            };
        }
    }

    record Entry(String word, String picture, String meaning) {}

    record Question(String prompt, String answer, String answerWord, List<String> options,
                    Map<String, String> labels, String clue, Map<String, Lesson.Picture> pictures,
                    Lesson.Picture cluePicture, Map<String, String> listenWords,
                    String answerMeaning, String answerPrompt, Lesson.Picture answerPicture, MissingLetters.Puzzle letters) {
        Question(String prompt, String answer, String answerWord, List<String> options,
                 Map<String, String> labels, String clue, Map<String, Lesson.Picture> pictures,
                 Lesson.Picture cluePicture, Map<String, String> listenWords,
                 String answerMeaning, String answerPrompt, Lesson.Picture answerPicture) {
            this(prompt, answer, answerWord, options, labels, clue, pictures, cluePicture, listenWords,
                answerMeaning, answerPrompt, answerPicture, null);
        }

        RoomView.Round view(String roundId, UUID attemptId, int number, boolean review) {
            return view(roundId, attemptId, number, review, null, false, false, true);
        }

        RoomView.Round view(String roundId, UUID attemptId, int number, boolean review,
                            MissingLetters.Progress progress, boolean hinted, boolean revealed, boolean includeChoiceWords) {
            return new RoomView.Round(roundId, attemptId, number, options, labels, clue, pictures, cluePicture,
                includeChoiceWords ? listenWords : null, review, letters == null ? null : letters.view(progress, hinted, revealed), null);
        }

        Question shuffleOptions() {
            if (options.size() < 2) return this;
            var order = new ArrayList<>(options);
            Collections.shuffle(order);
            if (SentenceBuilder.ordered(options) && order.stream().map(labels::get).toList().equals(options.stream().map(labels::get).toList()))
                Collections.rotate(order, 1);
            return new Question(prompt, answer, answerWord, List.copyOf(order), labels, clue, pictures,
                cluePicture, listenWords, answerMeaning, answerPrompt, answerPicture, letters);
        }

        String wordForChoice(String choice) {
            if (SentenceBuilder.ordered(options)) return java.util.Arrays.stream(choice.split("\\.")).map(labels::get).filter(java.util.Objects::nonNull).collect(java.util.stream.Collectors.joining(" "));
            if (letters != null && answer.equals(choice)) return answerWord;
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

    record Term(String id, Lesson.Card card) {}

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
        if (mode == Mode.MISSING_LETTERS || mode == Mode.GUESS_PICTURE || mode == Mode.FIND_OBJECTS || mode == Mode.LUCKY_WHEEL) throw new RoomError(BAD_REQUEST, "INVALID_GAME_SETTINGS");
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
        if (mode == Mode.WORD_RACE) {
            var terms = termsFor(cards);
            var targets = terms.stream().filter(term -> term.card().picture() != null
                && term.card().picture().kind() != Lesson.PictureKind.PLACEHOLDER).toList();
            if (terms.size() < 2 || targets.isEmpty()) throw new RoomError(BAD_REQUEST, "RACE_NEEDS_VOCABULARY");
            int choices = Math.min(terms.size(), Math.clamp(choiceCount == 0 ? 4 : choiceCount, 2, 4));
            return new GameDeck(mode, targets.stream().map(term -> question(mode, choices, terms, term, false)).toList(),
                targets.stream().map(Term::card).toList(), List.copyOf(cards), false);
        }
        if (mode == Mode.TRUE_FALSE) {
            return new GameDeck(mode, trueFalseQuestions(cards), List.copyOf(cards), List.copyOf(cards), legacy);
        }
        if (mode == Mode.SAY_IT || mode == Mode.GUESS_PICTURE || mode == Mode.FIND_OBJECTS || mode == Mode.LUCKY_WHEEL) {
            return new GameDeck(mode, cards.stream().map(card -> mode == Mode.SAY_IT ? sayItQuestion(card) : mysteryQuestion(card)).toList(),
                List.copyOf(cards), List.copyOf(cards), legacy);
        }
        if (mode == Mode.RELAY) {
            List<Lesson.Card> targets = List.copyOf(cards.subList(2, cards.size()));
            var terms = termsFor(targets);
            return new GameDeck(mode,
                terms.stream().map(term -> question(mode, 2, terms, term, false)).toList(),
                targets, List.copyOf(cards), legacy);
        }
        var terms = termsFor(cards);
        if (legacy) {
            Collections.shuffle(terms);
        }
        return new GameDeck(mode, terms.stream().map(term -> question(mode, choiceCount, terms, term, legacy)).toList(),
            terms.stream().map(Term::card).toList(), List.copyOf(cards), legacy);
    }

    static GameDeck sentences(List<Question> questions, List<Lesson.Card> intro) {
        var cards = questions.stream().map(question -> new Lesson.Card(question.answerWord(), question.answerMeaning(), null, question.answerPrompt())).toList();
        return new GameDeck(Mode.SENTENCE_FRAME, List.copyOf(questions), cards, List.copyOf(intro), false);
    }

    static GameDeck missingLetters(List<Lesson.Card> source, MissingLetters.Settings settings) {
        var cards = List.copyOf(source.subList(0, settings.questionCount()));
        return new GameDeck(Mode.MISSING_LETTERS, cards.stream().map(card -> missingQuestion(card, settings)).toList(),
            cards, cards, false, settings, List.copyOf(source));
    }

    List<Integer> questionOrder() {
        var order = new ArrayList<Integer>(questions.size());
        for (int i = 0; i < questions.size(); i++) order.add(i);
        if (mode != Mode.LUCKY_WHEEL && order.size() > 1) {
            var original = List.copyOf(order);
            Collections.shuffle(order);
            if (order.equals(original)) {
                Collections.rotate(order, ThreadLocalRandom.current().nextInt(1, order.size()));
            }
        }
        return List.copyOf(order);
    }

    GameDeck withSourceCards(List<Lesson.Card> source) {
        return new GameDeck(mode, questions, cards, introCards, legacy, lettersSettings, List.copyOf(source), mysterySettings, mysteryImages, findSettings, objectImages, allowDefaultImages, vocabulary, wheelSettings);
    }

    GameDeck withMysteryImages(Map<String, MysteryImage.Analysis> images) {
        return new GameDeck(mode, questions, cards, introCards, legacy, lettersSettings, sourceCards, mysterySettings, Map.copyOf(images), findSettings, objectImages, allowDefaultImages, vocabulary, wheelSettings);
    }

    GameDeck withObjectImages(Map<String, FindObjects.PreparedAsset> assets) {
        return new GameDeck(mode, questions, cards, introCards, legacy, lettersSettings, sourceCards,
            mysterySettings, mysteryImages, findSettings, Map.copyOf(assets), allowDefaultImages, vocabulary, wheelSettings);
    }

    GameDeck withDefaultImages(boolean allowed) {
        return new GameDeck(mode, questions, cards, introCards, legacy, lettersSettings, sourceCards, mysterySettings,
            mysteryImages, findSettings, objectImages, allowed, vocabulary, wheelSettings);
    }

    GameDeck withFindSettings(FindObjects.Settings input) {
        if (mode != Mode.FIND_OBJECTS) return this;
        var settings = FindObjects.Settings.resolve(input == null ? findSettings : input);
        if (cards.size() < settings.count() && !settings.acceptFewer())
            throw new RoomError(BAD_REQUEST, "FIND_CONFIRM_FEWER");
        return new GameDeck(mode, questions, cards, introCards, legacy, lettersSettings, sourceCards,
            mysterySettings, mysteryImages, settings, objectImages, allowDefaultImages, vocabulary, wheelSettings);
    }

    GameDeck withVocabulary(VocabularyClassification.Preparation prepared) {
        return new GameDeck(mode, questions, cards, introCards, legacy, lettersSettings, sourceCards,
            mysterySettings, mysteryImages, findSettings, objectImages, allowDefaultImages, prepared, wheelSettings);
    }

    GameDeck withWheelSettings(LuckyWheel.Settings input) {
        if (mode != Mode.LUCKY_WHEEL) return this;
        var settings = LuckyWheel.Settings.resolve(input == null ? wheelSettings : input);
        LuckyWheel.validate(cards, settings);
        return new GameDeck(mode, questions, cards, introCards, legacy, lettersSettings, sourceCards,
            mysterySettings, mysteryImages, findSettings, objectImages, allowDefaultImages, vocabulary, settings);
    }

    GameDeck withRaceSource(WordRace.Source source) {
        if (racePool == null || racePool.settings().gameplay() != WordRace.Gameplay.ADVENTURE) return this;
        return new GameDeck(mode, questions, cards, introCards, legacy, lettersSettings, sourceCards,
            mysterySettings, mysteryImages, findSettings, objectImages, allowDefaultImages, vocabulary, wheelSettings,
            new WordRace.Pool(racePool.settings(), racePool.items(), source));
    }

    MysteryGame mysteryFor(Question question) {
        var picture = question.cluePicture();
        var analysis = picture == null ? null : mysteryImages.get(picture.value());
        var round = new MysteryGame(MysteryGame.Settings.resolve(mysterySettings), analysis);
        round.prepareOptions(question.answerWord(), mysteryWords());
        return round;
    }

    private List<String> mysteryWords() {
        var distinct = new java.util.LinkedHashMap<String, String>();
        for (var card : sourceCards) if (card.word() != null && !card.word().isBlank()) {
            distinct.putIfAbsent(LessonDecks.key(card.word()), card.word());
        }
        return List.copyOf(distinct.values());
    }

    GameDeck withMysterySettings(MysteryGame.Settings input) {
        if (mode != Mode.GUESS_PICTURE) return this;
        var settings = MysteryGame.Settings.resolve(input);
        if (settings.answerMode() != MysteryGame.AnswerMode.SPOKEN && mysteryWords().size() < settings.answerCount()) {
            throw new RoomError(BAD_REQUEST, "MYSTERY_NEEDS_OPTIONS");
        }
        return new GameDeck(mode, questions, cards, introCards, legacy, lettersSettings, sourceCards, settings, mysteryImages, findSettings, objectImages, allowDefaultImages, vocabulary, wheelSettings);
    }

    boolean usesDefaultImages() {
        return introCards.stream().anyMatch(card -> card.picture() != null && card.picture().kind() == Lesson.PictureKind.PLACEHOLDER);
    }

    private static Question missingQuestion(Lesson.Card card, MissingLetters.Settings settings) {
        return new Question(card.word(), MissingLetters.COMPLETE, card.word(), List.of(), null, null, null,
            settings.showPicture() ? card.picture() : null, null, optionalText(card.meaning()),
            optionalText(card.readPrompt()), card.picture(), MissingLetters.create(card.word(), settings.difficulty()));
    }

    static ArrayList<Term> termsFor(List<Lesson.Card> cards) {
        return new ArrayList<>(cards.stream().map(card -> new Term(UUID.randomUUID().toString(), card)).toList());
    }

    private static Lesson.Card farmCard(String word, String meaning, String animal, String prompt) {
        return new Lesson.Card(word, meaning, new Lesson.Picture(Lesson.PictureKind.ANIMAL, animal), prompt);
    }

    private static Question farmQuestion(String prompt, String answer, List<String> options) {
        return new Question(prompt, answer, answer, options, null, null, null, null, null, null, prompt, null);
    }

    static List<Question> trueFalseQuestions(List<Lesson.Card> cards) {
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

    private static Question mysteryQuestion(Lesson.Card card) {
        return new Question(card.word(), SPEAKING_SUCCESS, card.word(), List.of(), null,
            null, null, card.picture(), null, optionalText(card.meaning()), optionalText(card.readPrompt()), card.picture());
    }

    static Question question(Mode mode, int choiceCount, List<Term> terms, Term target, boolean legacy) {
        List<Term> alternatives = new ArrayList<>(terms);
        alternatives.remove(target);
        Collections.shuffle(alternatives);
        List<Term> options = new ArrayList<>(alternatives.subList(0, choiceCount - 1));
        options.add(target);
        Collections.shuffle(options);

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
        Lesson.Picture cluePicture = mode == Mode.PICTURE_WORD || mode == Mode.WORD_RACE ? card.picture() : null;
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
