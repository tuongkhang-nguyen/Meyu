package com.littleenglishquest;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

interface RoomView {
    enum State { LOBBY, INTRO, ROUND_OPEN, ROUND_REVEALED, FINISHED, CLOSED }

    record RoomInfo(String code, UUID gameId, State state, long revision, int stars, GameDeck.Mode mode, int totalRounds,
                    String teacherName, int submittedCount, int playerCount, boolean showReadingPrompt, boolean autoReview,
                    RoundTiming timing, Instant expiresAt, boolean canExtend, boolean teacherSpeaking, long pauseVersion) {}
    record RoundTiming(long serverTime, long choicesOpenAt) {}
    record Round(String roundId, UUID attemptId, int number, List<String> options,
                 Map<String, String> labels, String clue, Map<String, Lesson.Picture> pictures,
                 Lesson.Picture cluePicture, Map<String, String> choiceWords, boolean review) {}
    record Player(UUID id, String avatar, String name, String selection, String selectedWord, Boolean correct,
                  Boolean spokenReady, Boolean speakingMark) {}
    record AvatarStatus(UUID id, String avatar, boolean submitted) {}
    record Classmate(UUID id, String avatar, String name) {}
    record Classroom(UUID selfId, List<Classmate> members) {}
    record SpeakingTurn(String name, boolean self) {}
    enum ScreenPanel { MAIN, AVATAR, NAME, WAITING }
    enum ScreenStatus { UNKNOWN, VISIBLE, BACKGROUND, STALE }
    enum ScreenAction { GUIDE, RETURN }
    record ScreenHelp(UUID id, ScreenAction action, long expiresAt) {}
    record Screen(UUID playerId, ScreenStatus status, Integer width, ScreenPanel panel,
                  ScreenHelp help, boolean helpShown) {}
    record ScreenPreview(Screen screen, Child view) {}
    record RejoinCode(String code, Instant expiresAt) {}
    record Intro(int number, int total, UUID stepId, String word, String meaning, Lesson.Picture picture) {}
    record Word(String word, String meaning) {}
    record HardWord(Word term, int mistakenPlayers) {}
    record PlayerResult(UUID id, String avatar, String name, Instant joinedAt, int firstCorrect,
                        int participatedRounds, List<Word> mistakes) {}
    record Report(int totalWords, int totalRounds, List<PlayerResult> players, List<HardWord> hardWords) {}
    record FinishedGame(UUID gameId, String lessonName, Instant finishedAt, Report report) {}
    record MissedQuestion(int number, String prompt, Lesson.Picture picture, String choice, String answer) {}
    record ChildResult(int correctCount, List<MissedQuestion> missedQuestions) {}
    enum RelayStage { WAITING, FIND, READY, PLACE, PLACED }
    record RelayPerson(String name, String avatar) {}
    record RelayTile(String word, Lesson.Picture picture) {}
    record RelaySlot(String id, RelayTile anchor, List<RelayTile> placed) {}
    record Relay(RelayStage stage, RelayPerson finder, RelayPerson receiver, boolean canAct,
                 RelayTile carried, List<RelaySlot> slots) {}

    record Guest(RoomInfo room, List<String> avatars, boolean full, String reason) implements RoomView {
        public String getRole() { return "guest"; }
    }

    record Teacher(RoomInfo room, Round round, String prompt, String answer,
                   List<Player> players, String lessonName, Intro intro, Boolean roundPassed,
                   Report report, List<FinishedGame> pastGames, Relay relay, UUID invitedSpeakerId) implements RoomView {
        public String getRole() { return "teacher"; }
    }

    record Child(RoomInfo room, Round round, String avatar, String name, String selection, String spokenPrompt,
                 String answer, String answerMeaning, String answerPrompt, Lesson.Picture answerPicture,
                 String answerWord, Boolean correct, List<String> avatars, Intro intro,
                 List<AvatarStatus> readiness, Boolean spokenReady, ChildResult result, Relay relay,
                 ScreenHelp screenHelp, Classroom classroom, SpeakingTurn speakingTurn) implements RoomView {
        public String getRole() { return "child"; }
    }

    record Ended(RoomInfo room, String reason) implements RoomView {
        public String getRole() { return "ended"; }
    }
}
