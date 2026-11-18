package com.littleenglishquest;

import java.util.List;
import java.util.Map;
import java.util.UUID;

interface RoomView {
    enum State { LOBBY, ROUND_OPEN, ROUND_REVEALED, FINISHED, CLOSED }

    record RoomInfo(String code, State state, long revision, int stars, GameDeck.Mode mode, int totalRounds,
                    String teacherName, int submittedCount, int playerCount, boolean showReadingPrompt) {}
    record Round(String roundId, UUID attemptId, int number, List<String> options,
                 Map<String, String> labels, String clue, Map<String, Lesson.Picture> pictures,
                 Lesson.Picture cluePicture) {}
    record Player(String avatar, String name, String selection, String selectedWord, Boolean correct) {}

    record Guest(RoomInfo room, List<String> avatars, boolean full, String reason) implements RoomView {
        public String getRole() { return "guest"; }
    }

    record Teacher(RoomInfo room, Round round, String prompt, String answer,
                   List<Player> players, String lessonName) implements RoomView {
        public String getRole() { return "teacher"; }
    }

    record Child(RoomInfo room, Round round, String avatar, String name, String selection, String spokenPrompt,
                 String answer, String answerMeaning, String answerPrompt, Lesson.Picture answerPicture,
                 String answerWord, Boolean correct, List<String> avatars) implements RoomView {
        public String getRole() { return "child"; }
    }

    record Ended(RoomInfo room, String reason) implements RoomView {
        public String getRole() { return "ended"; }
    }
}
