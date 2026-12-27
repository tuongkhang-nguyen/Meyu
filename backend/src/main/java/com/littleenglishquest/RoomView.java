package com.littleenglishquest;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

interface RoomView {
    enum State { LOBBY, INTRO, ROUND_OPEN, ROUND_REVEALED, FINISHED, CLOSED }

    record RoomInfo(String code, UUID gameId, State state, long revision, int stars, GameDeck.Mode mode, int totalRounds,
                    String teacherName, int submittedCount, int playerCount, boolean showReadingPrompt,
                    RoundTiming timing, Instant expiresAt, boolean canExtend, boolean teacherSpeaking, long pauseVersion,
                    int capacity, boolean prefer3d, WebsiteSettings.Look appearance, WebsiteSettings.Sound sound, MissingLetters.Settings lettersSettings,
                    Integer sourceCardCount, boolean usingDefaultImages, MysteryGame.Settings mysterySettings,
                    String curriculumTitle, Race race, boolean spaceOpen) {}
    record Race(UUID pupilId, String questionType, double progress, List<String> masteredQuestions,
                List<String> reviewQuestions, List<String> unfinishedQuestions, boolean complete, int requestedQuestions,
                UUID questionId, List<WordRace.ReviewItem> reviewItems, String revealedText, AdventureRace.View adventure,
                AdventureReview.View smartReview) {}
    record RoundTiming(long serverTime, long choicesOpenAt) {}
    record Round(String roundId, UUID attemptId, int number, List<String> options,
                 Map<String, String> labels, String clue, Map<String, Lesson.Picture> pictures,
                 Lesson.Picture cluePicture, Map<String, String> choiceWords, boolean review, MissingLetters.View letters,
                 Mystery mystery, FindObjects.View findObjects, LuckyWheel.View wheel) {
        Round(String roundId, UUID attemptId, int number, List<String> options, Map<String, String> labels, String clue,
              Map<String, Lesson.Picture> pictures, Lesson.Picture cluePicture, Map<String, String> choiceWords,
              boolean review, MissingLetters.View letters, Mystery mystery) {
            this(roundId, attemptId, number, options, labels, clue, pictures, cluePicture, choiceWords, review, letters, mystery, null, null);
        }
        Round(String roundId, UUID attemptId, int number, List<String> options, Map<String, String> labels, String clue,
              Map<String, Lesson.Picture> pictures, Lesson.Picture cluePicture, Map<String, String> choiceWords,
              boolean review, MissingLetters.View letters, Mystery mystery, FindObjects.View findObjects) {
            this(roundId, attemptId, number, options, labels, clue, pictures, cluePicture, choiceWords, review, letters, mystery, findObjects, null);
        }
    }
    record MysteryBoard(int rows, int columns, MysteryImage.Region image) {}
    record Mystery(int gridSize, MysteryBoard board, List<Integer> opened, boolean retry, Boolean correct, MysteryClock clock, MysteryResponse response,
                   String word, String meaning, String prompt) {}
    record MysteryOption(UUID id, String word) {}
    record MysteryResponse(MysteryGame.AnswerMode mode, int count, boolean hint, List<MysteryOption> options,
                           MysteryOption selected, Boolean selectionCorrect, MysteryGame.Method method, boolean pending) {}
    record MysteryClock(MysteryGame.Phase phase, long version, long elapsedMs, long durationMs, long serverTime,
                        List<Integer> order, List<Integer> manualOpened, String speaker, boolean self) {}
    record Player(UUID id, String avatar, String name, String selection, String selectedWord, Boolean correct,
                  Boolean spokenReady, Boolean speakingMark, MissingLetters.View letters,
                  RoomRewards.View rewards, Savings savings) {}
    /** Stars the child keeps between lessons. Only for a child the teacher chose for this room. */
    record Savings(UUID pupilId, int wallet, String wish) {}
    record Seat(UUID id, String avatar, String name, boolean taken) {}
    record AvatarStatus(UUID id, String avatar, boolean submitted) {}
    record Classmate(UUID id, String avatar, String name) {}
    record Classroom(UUID selfId, List<Classmate> members) {}
    record SpeakingTurn(String name, boolean self) {}
    record RevealedCard(String word, String meaning, String prompt, Lesson.Picture picture) {}
    enum ScreenStatus { UNKNOWN, VISIBLE, BACKGROUND, STALE }
    record Screen(UUID playerId, ScreenStatus status) {}
    record ScreenPreview(Screen screen, Child view) {}
    record RejoinCode(String code, Instant expiresAt) {}
    record Intro(int number, int total, UUID stepId, String word, String meaning, Lesson.Picture picture) {}
    record Word(String word, String meaning) {}
    record HardWord(Word term, int mistakenPlayers) {}
    record PlayerResult(UUID id, String avatar, String name, Instant joinedAt, int firstCorrect,
                        int participatedRounds, List<Word> mistakes, FindSummary findSummary, RoomRewards.View rewards) {
        PlayerResult(UUID id, String avatar, String name, Instant joinedAt, int firstCorrect,
                     int participatedRounds, List<Word> mistakes) {
            this(id, avatar, name, joinedAt, firstCorrect, participatedRounds, mistakes, null, null);
        }
    }
    record Report(int totalWords, int totalRounds, List<PlayerResult> players, List<HardWord> hardWords, LuckyWheel.Summary wheel,
                  Integer completedRounds) {
        Report(int totalWords, int totalRounds, List<PlayerResult> players, List<HardWord> hardWords, LuckyWheel.Summary wheel) {
            this(totalWords, totalRounds, players, hardWords, wheel, null);
        }

        Report(int totalWords, int totalRounds, List<PlayerResult> players, List<HardWord> hardWords) {
            this(totalWords, totalRounds, players, hardWords, null);
        }
    }
    record FinishedGame(UUID gameId, String lessonName, Instant finishedAt, Report report, Race race) {}
    record MissedQuestion(int number, String prompt, Lesson.Picture picture, String choice, String answer) {}
    record FindSummary(int found, int incorrect, int revealed, int unfinished, int attempts) {}
    record ChildResult(int correctCount, List<MissedQuestion> missedQuestions, FindSummary findSummary, LuckyWheel.Summary wheel) {
        ChildResult(int correctCount, List<MissedQuestion> missedQuestions) {
            this(correctCount, missedQuestions, null, null);
        }
        ChildResult(int correctCount, List<MissedQuestion> missedQuestions, FindSummary findSummary) {
            this(correctCount, missedQuestions, findSummary, null);
        }
    }
    enum RelayStage { WAITING, FIND, READY, PLACE, PLACED }
    record RelayPerson(String name, String avatar) {}
    record RelayTile(String word, Lesson.Picture picture) {}
    record RelaySlot(String id, RelayTile anchor, List<RelayTile> placed) {}
    record Relay(RelayStage stage, RelayPerson finder, RelayPerson receiver, boolean canAct,
                 RelayTile carried, List<RelaySlot> slots) {}

    /** With seats, the teacher already chose the children and a guest only picks their own one. */
    record Guest(RoomInfo room, List<String> avatars, boolean full, String reason, List<Seat> seats) implements RoomView {
        public String getRole() { return "guest"; }
    }

    record Teacher(RoomInfo room, Round round, String prompt, String answer,
                   List<Player> players, String lessonName, Intro intro, Boolean roundPassed,
                   Report report, List<FinishedGame> pastGames, Relay relay, UUID invitedSpeakerId,
                   AdventureLearning.Summary learningSummary, RevealedCard revealedCard, List<Seat> seats) implements RoomView {
        public String getRole() { return "teacher"; }
    }

    record Child(RoomInfo room, Round round, String avatar, String name, String selection, String spokenPrompt,
                 String answer, String answerMeaning, String answerPrompt, Lesson.Picture answerPicture,
                 String answerWord, Boolean correct, List<String> avatars, Intro intro,
                 List<AvatarStatus> readiness, Boolean spokenReady, ChildResult result, Relay relay,
                 Classroom classroom, SpeakingTurn speakingTurn,
                 RoomRewards.View rewards, AdventureLearning.Victory victorySummary, Savings savings) implements RoomView {
        public String getRole() { return "child"; }
    }

    record Ended(RoomInfo room, String reason, AdventureLearning.Victory victorySummary) implements RoomView {
        public String getRole() { return "ended"; }
    }
}
