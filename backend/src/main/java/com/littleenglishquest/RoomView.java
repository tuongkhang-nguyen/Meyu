package com.littleenglishquest;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

interface RoomView {
    enum State { LOBBY, INTRO, ROUND_OPEN, ROUND_REVEALED, FINISHED, CLOSED }

    record RoomInfo(String code, State state, long revision, int stars, GameDeck.Mode mode, int totalRounds,
                    String teacherName, int submittedCount, int playerCount, boolean showReadingPrompt, boolean autoReview) {}
    record Round(String roundId, UUID attemptId, int number, List<String> options,
                 Map<String, String> labels, String clue, Map<String, Lesson.Picture> pictures,
                 Lesson.Picture cluePicture, boolean review) {}
    record Player(String avatar, String name, String selection, String selectedWord, Boolean correct,
                  Boolean spokenReady, Boolean speakingMark) {}
    record AvatarStatus(String avatar, boolean submitted) {}
    record Intro(int number, int total, UUID stepId, String word, String meaning, Lesson.Picture picture) {}
    record Word(String word, String meaning) {}
    record HardWord(Word term, int mistakenPlayers) {}
    record PlayerResult(String avatar, String name, Instant joinedAt, int firstCorrect, List<Word> mistakes) {}
    record Report(int totalWords, List<PlayerResult> players, List<HardWord> hardWords) {}

    record Guest(RoomInfo room, List<String> avatars, boolean full, String reason) implements RoomView {
        public String getRole() { return "guest"; }
    }

    record Teacher(RoomInfo room, Round round, String prompt, String answer,
                   List<Player> players, String lessonName, Intro intro, Boolean roundPassed,
                   Report report) implements RoomView {
        public String getRole() { return "teacher"; }
    }

    record Child(RoomInfo room, Round round, String avatar, String name, String selection, String spokenPrompt,
                 String answer, String answerMeaning, String answerPrompt, Lesson.Picture answerPicture,
                 String answerWord, Boolean correct, List<String> avatars, Intro intro,
                 List<AvatarStatus> readiness, Boolean spokenReady) implements RoomView {
        public String getRole() { return "child"; }
    }

    record Ended(RoomInfo room, String reason) implements RoomView {
        public String getRole() { return "ended"; }
    }
}
