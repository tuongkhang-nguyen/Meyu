package com.littleenglishquest;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

record Lesson(UUID id, Draft draft, Instant updatedAt, Long revision) {
    Lesson {
        if (revision == null) revision = 0L;
    }

    record Draft(String name, String note, List<Card> cards) {}
    record Card(String word, String meaning, Picture picture, String readPrompt) {}
    record Picture(PictureKind kind, String value) {}
    enum PictureKind { EMOJI, ANIMAL, UPLOAD, PLACEHOLDER }
    record Summary(UUID id, String name, String note, int cardCount, Instant updatedAt, Long revision) {}
    record Issue(Integer cardIndex, String field, String code) {}

    Summary summary() {
        return new Summary(id, draft.name(), draft.note(), draft.cards().size(), updatedAt, revision);
    }

    static class Invalid extends RuntimeException {
        final List<Issue> issues;

        Invalid(List<Issue> issues) {
            this.issues = List.copyOf(issues);
        }
    }
}
