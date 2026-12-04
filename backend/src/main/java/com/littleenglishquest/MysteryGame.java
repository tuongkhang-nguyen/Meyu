package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.IntStream;

/** Round timing is derived from the room clock. The room lock guards all mutations. */
final class MysteryGame {
    enum AnswerMode { SPOKEN, CHOICE, HYBRID }
    enum Method { SPOKEN, CHOICE, HINT, REVEALED }

    record Settings(Boolean auto, Integer gridSize, Integer durationSeconds, Boolean smartGrid, AnswerMode answerMode,
                    Integer answerCount) {
        Settings(Boolean auto, Integer gridSize, Integer durationSeconds) { this(auto, gridSize, durationSeconds, false); }
        Settings(Boolean auto, Integer gridSize, Integer durationSeconds, Boolean smartGrid) {
            this(auto, gridSize, durationSeconds, smartGrid, null, null);
        }

        static Settings resolve(Settings input) {
            boolean auto = input == null || !Boolean.FALSE.equals(input.auto);
            int grid = input == null || input.gridSize == null ? (auto ? 8 : 3) : input.gridSize;
            int duration = input == null || input.durationSeconds == null ? 30 : input.durationSeconds;
            if (!Set.of(3, 6, 8, 10).contains(grid) || !Set.of(20, 30, 45, 60).contains(duration)) {
                throw new RoomError(BAD_REQUEST, "INVALID_GAME_SETTINGS");
            }
            var mode = input == null || input.answerMode == null ? AnswerMode.SPOKEN : input.answerMode;
            int count = input == null || input.answerCount == null ? 3 : input.answerCount;
            if (!Set.of(2, 3, 4).contains(count)) throw new RoomError(BAD_REQUEST, "INVALID_GAME_SETTINGS");
            return new Settings(auto, grid, duration, input != null && Boolean.TRUE.equals(input.smartGrid), mode, count);
        }
    }

    enum Phase { MANUAL, READY, RUNNING, TEACHER_PAUSED, BUZZED, FEEDBACK, FULLY_REVEALED, CORRECT, ANSWER_REVEALED }
    final Settings settings;
    final List<Integer> order;
    final RoomView.MysteryBoard board;
    final Set<Integer> extra = new LinkedHashSet<>();
    private Phase state;
    private Long startedAt;
    private long usedMs;
    long version;
    String buzzer;
    boolean retry;
    List<RoomView.MysteryOption> options = List.of();
    UUID correctOption;
    RoomView.MysteryOption selected;
    boolean hint;
    Boolean selectionCorrect;
    Method method;
    long feedbackUntil;

    MysteryGame(Settings settings, MysteryImage.Analysis analysis) {
        this.settings = settings;
        MysteryImage.Region region = analysis == null ? null : analysis.region;
        double ratio = region == null ? 1 : region.ratio();
        int rows = settings.gridSize;
        int columns = settings.gridSize;
        if (settings.smartGrid && ratio > 1) rows = Math.max(2, (int) Math.round(rows / ratio));
        if (settings.smartGrid && ratio < 1) columns = Math.max(2, (int) Math.round(columns * ratio));
        board = new RoomView.MysteryBoard(rows, columns, region);
        if (analysis == null) {
            var tiles = new ArrayList<>(IntStream.range(0, rows * columns).boxed().toList());
            Collections.shuffle(tiles);
            order = List.copyOf(tiles);
        } else {
            order = analysis.revealOrder(rows, columns);
        }
        state = Phase.READY;
    }

    void prepareOptions(String answer, List<String> words) {
        if (settings.answerMode == AnswerMode.SPOKEN) return;
        var alternatives = new ArrayList<>(words.stream().filter(word -> !LessonDecks.key(word).equals(LessonDecks.key(answer))).toList());
        Collections.shuffle(alternatives);
        var choices = new ArrayList<RoomView.MysteryOption>();
        correctOption = UUID.randomUUID();
        choices.add(new RoomView.MysteryOption(correctOption, answer));
        alternatives.stream().limit(settings.answerCount - 1L)
            .forEach(word -> choices.add(new RoomView.MysteryOption(UUID.randomUUID(), word)));
        Collections.shuffle(choices);
        options = List.copyOf(choices);
    }

    long durationMs() { return settings.durationSeconds * 1_000L; }

    long elapsed(long now) {
        return Math.min(durationMs(), usedMs + (startedAt == null ? 0L : Math.max(0L, now - startedAt)));
    }

    Phase phase(long now) {
        return state == Phase.RUNNING && elapsed(now) == durationMs() ? Phase.FULLY_REVEALED : state;
    }

    List<Integer> opened(long now) {
        if (state == Phase.CORRECT || state == Phase.ANSWER_REVEALED) return order;
        int count = (int) (elapsed(now) * order.size() / durationMs());
        var opened = new LinkedHashSet<>(order.subList(0, count));
        opened.addAll(extra);
        return List.copyOf(opened);
    }

    void start(long now) {
        state = settings.auto ? Phase.RUNNING : Phase.MANUAL;
        startedAt = settings.auto ? now : null;
        version++;
    }

    void pause(long now) { freeze(Phase.TEACHER_PAUSED, now); }

    void buzz(String player, long now) {
        buzzer = player;
        retry = false;
        hint = false;
        selected = null;
        selectionCorrect = null;
        method = null;
        freeze(Phase.BUZZED, now);
    }

    void resume(long now, boolean tryAgain) {
        buzzer = null;
        pendingOption = null;
        hint = false;
        retry = tryAgain;
        start(now);
    }

    void reveal(boolean correct, long now) {
        retry = false;
        if (method == null || !correct) method = correct ? Method.SPOKEN : Method.REVEALED;
        freeze(correct ? Phase.CORRECT : Phase.ANSWER_REVEALED, now);
    }

    boolean canChoose() { return state == Phase.BUZZED && (settings.answerMode == AnswerMode.CHOICE || hint); }

    UUID pendingOption;

    void submit(UUID optionId) {
        requireOption(optionId);
        pendingOption = optionId;
    }

    private RoomView.MysteryOption requireOption(UUID optionId) {
        return options.stream().filter(option -> option.id().equals(optionId)).findFirst()
            .orElseThrow(() -> new RoomError(BAD_REQUEST, "INVALID_CHOICE"));
    }

    boolean answer(UUID optionId, long now) {
        selected = requireOption(optionId);
        pendingOption = null;
        selectionCorrect = correctOption.equals(optionId);
        method = hint ? Method.HINT : Method.CHOICE;
        if (!selectionCorrect) {
            feedbackUntil = now + 750;
            freeze(Phase.FEEDBACK, now);
        }
        return selectionCorrect;
    }

    boolean finishFeedback(long now) {
        if (state != Phase.FEEDBACK || now < feedbackUntil) return false;
        resume(feedbackUntil, true);
        return true;
    }

    private void freeze(Phase next, long now) {
        usedMs = elapsed(now);
        startedAt = null;
        state = next;
        version++;
    }
}
