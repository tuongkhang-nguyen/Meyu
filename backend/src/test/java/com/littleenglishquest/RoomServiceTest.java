package com.littleenglishquest;

import static com.littleenglishquest.RoomService.Command.*;
import static com.littleenglishquest.RoomView.State.*;
import static org.assertj.core.api.Assertions.*;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;

class RoomServiceTest {
    private static final GameDeck FARM = GameDeck.prepare(GameDeck.Mode.FARM, null);
    private final TestClock clock = new TestClock();
    private final List<Object> updates = new ArrayList<>();
    private final RoomService rooms = new RoomService(clock, Duration.ofHours(2), updates::add);

    @Test
    void introductionSharesTheCurrentCardWithLateJoinersAndStartsTheFirstRound() {
        var id = UUID.randomUUID();
        var picture = new Lesson.Picture(Lesson.PictureKind.UPLOAD, id.toString());
        var deck = GameDeck.build(GameDeck.Mode.MEANING_WORD, 2, List.of(
            new Lesson.Card("sunny", "Có nắng", picture, ""),
            new Lesson.Card("rainy", "Có mưa", null, ""),
            new Lesson.Card("cloudy", "Nhiều mây", null, "")), false);
        String code = ((RoomView.Teacher) rooms.create("teacher", deck, "Weather", "Mai", true)).room().code();
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", INTRO_NEXT, null, null));
        rooms.join(code, "first", "rabbit");
        var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        assertThat(started.room().state()).isEqualTo(INTRO);
        assertThat(started.round()).isNull();
        assertThat(started.intro().word()).isEqualTo("sunny");
        assertThat(started.intro().meaning()).isEqualTo("Có nắng");
        assertThat(started.intro().total()).isEqualTo(3);
        rooms.requireRoundImage(code, "first", id);
        assertError("IMAGE_NOT_FOUND", () -> rooms.requireRoundImage(code, "guest", id));
        assertError("INVALID_STATE", () -> rooms.choose(code, "first", null, null, "sunny"));
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", START, null, null));
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", RETRY, null, null));
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", INTRO_PREV, null, started.intro().stepId()));
        var second = (RoomView.Teacher) rooms.command(code, "teacher", INTRO_NEXT, null, started.intro().stepId());
        assertThat(second.intro().word()).isEqualTo("rainy");
        assertError("STALE_ATTEMPT", () -> rooms.command(code, "teacher", INTRO_NEXT, null, started.intro().stepId()));
        assertError("IMAGE_NOT_FOUND", () -> rooms.requireRoundImage(code, "first", id));
        var late = (RoomView.Child) rooms.join(code, "late", "cow");
        assertThat(late.intro()).isEqualTo(second.intro());
        var previous = (RoomView.Teacher) rooms.command(code, "teacher", INTRO_PREV, null, late.intro().stepId());
        assertThat(previous.intro().word()).isEqualTo("sunny");
        var reading = previous;
        for (int index = 0; index < 3; index++) {
            reading = (RoomView.Teacher) rooms.command(code, "teacher", INTRO_NEXT, null, reading.intro().stepId());
        }
        assertThat(reading.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(reading.round().number()).isEqualTo(1);
        assertThat(reading.intro()).isNull();
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", SKIP_INTRO, null, null));
    }

    @Test
    void teacherCanSkipIntroduction() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM, null, null, true)).room().code();
        rooms.join(code, "first", "rabbit");
        var intro = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var playing = (RoomView.Teacher) rooms.command(code, "teacher", SKIP_INTRO, null, intro.intro().stepId());
        assertThat(playing.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(playing.round().number()).isEqualTo(1);
        assertThat(playing.room().stars()).isZero();
    }

    @Test
    void speakingRoundFinalizesOnlyTeacherMarksWhenRevealed() {
        var card = new Lesson.Card("duck", "Vịt", new Lesson.Picture(Lesson.PictureKind.EMOJI, "🦆"), "");
        var deck = GameDeck.build(GameDeck.Mode.SAY_IT, 0, List.of(card), false);
        String code = ((RoomView.Teacher) rooms.create("teacher", deck)).room().code();
        rooms.join(code, "first", "rabbit");
        rooms.join(code, "second", "cow");
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", MARK, null, null, "rabbit", true));

        var initial = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var round = initial.round();
        assertThat(round.options()).isEmpty();
        assertThat(round.clue()).isEqualTo("duck");
        assertError("INVALID_STATE", () -> rooms.choose(code, "first", round.roundId(), round.attemptId(), "spoken-ok"));
        assertError("CHILD_ONLY", () -> rooms.spoken(code, "teacher", round.roundId(), round.attemptId()));
        assertError("TEACHER_ONLY", () -> rooms.command(code, "first", MARK, round.roundId(), round.attemptId(), "rabbit", true));
        assertError("INVALID_REQUEST", () -> rooms.command(code, "teacher", MARK, round.roundId(), round.attemptId(), "rabbit", null));
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId()));
        var ready = (RoomView.Child) rooms.spoken(code, "first", round.roundId(), round.attemptId());
        assertThat(ready.spokenReady()).isTrue();
        assertThat(rooms.spoken(code, "first", round.roundId(), round.attemptId())).isEqualTo(ready);
        rooms.command(code, "teacher", MARK, round.roundId(), round.attemptId(), "rabbit", false);

        var retry = (RoomView.Teacher) rooms.command(code, "teacher", RETRY, round.roundId(), round.attemptId());
        assertThat(retry.players().getFirst().spokenReady()).isFalse();
        assertThat(retry.players().getFirst().speakingMark()).isNull();
        assertError("STALE_ATTEMPT", () -> rooms.spoken(code, "first", round.roundId(), round.attemptId()));
        assertError("STALE_ATTEMPT", () -> rooms.command(code, "teacher", MARK, round.roundId(), round.attemptId(), "rabbit", true));
        var attemptId = retry.round().attemptId();
        rooms.command(code, "teacher", MARK, round.roundId(), attemptId, "rabbit", false);
        rooms.command(code, "teacher", MARK, round.roundId(), attemptId, "rabbit", true);
        var marked = (RoomView.Teacher) rooms.command(code, "teacher", MARK, round.roundId(), attemptId, "cow", false);
        assertThat(marked.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(marked.players()).extracting(RoomView.Player::speakingMark).containsExactly(true, false);
        var privateView = (RoomView.Child) rooms.snapshot(code, "first");
        assertThat(privateView.correct()).isNull();
        assertThat(privateView.selection()).isNull();
        assertThat(privateView.answer()).isNull();

        var revealed = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, round.roundId(), attemptId);
        assertThat(revealed.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(revealed.room().stars()).isEqualTo(1);
        assertThat(((RoomView.Child) rooms.snapshot(code, "first")).correct()).isTrue();
        assertThat(((RoomView.Child) rooms.snapshot(code, "second")).correct()).isFalse();
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", MARK, round.roundId(), attemptId, "cow", true));
        var report = next(code, revealed).report();
        assertThat(report.players()).extracting(RoomView.PlayerResult::firstCorrect).containsExactly(1, 0);
        assertThat(report.players().getFirst().mistakes()).isEmpty();
        assertThat(report.players().getLast().mistakes()).containsExactly(new RoomView.Word("duck", "Vịt"));
    }

    @Test
    void reviewRoundsAreInsertedAfterTwoRoundsOrAtTheEndAndNeverRepeated() {
        var deck = GameDeck.build(GameDeck.Mode.MEANING_WORD, 2, List.of(
            new Lesson.Card("sunny", "Có nắng", null, ""),
            new Lesson.Card("rainy", "Có mưa", null, ""),
            new Lesson.Card("cloudy", "Nhiều mây", null, ""),
            new Lesson.Card("windy", "Có gió", null, "")), false);
        String code = ((RoomView.Teacher) rooms.create("teacher", deck, "Weather", "Mai", false, true)).room().code();
        rooms.join(code, "first", "rabbit");
        var round = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var firstOptions = round.round().options().stream().map(round.round().labels()::get).toList();
        assertThat(round.room().totalRounds()).isEqualTo(4);
        var incorrect = submitWord(code, round, false);
        assertThat(incorrect.room().totalRounds()).isEqualTo(5);
        assertThat(incorrect.room().stars()).isZero();
        assertThat(((RoomView.Teacher) rooms.snapshot(code, "teacher")).roundPassed()).isFalse();
        round = (RoomView.Teacher) rooms.command(code, "teacher", RETRY, round.round().roundId(), round.round().attemptId());
        assertThat(submitWord(code, round, false).room().totalRounds()).isEqualTo(5);

        for (String word : List.of("rainy", "cloudy")) {
            round = next(code, round);
            assertThat(round.prompt()).isEqualTo(word);
            assertThat(round.round().review()).isFalse();
            submitWord(code, round, true);
        }
        round = next(code, round);
        assertThat(round.round().review()).isTrue();
        assertThat(round.round().number()).isEqualTo(4);
        assertThat(round.prompt()).isEqualTo("sunny");
        assertThat(round.round().options().stream().map(round.round().labels()::get).toList()).isNotEqualTo(firstOptions);
        assertThat(submitWord(code, round, false).room().totalRounds()).isEqualTo(5);

        round = next(code, round);
        assertThat(round.prompt()).isEqualTo("windy");
        assertThat(round.round().review()).isFalse();
        assertThat(submitWord(code, round, false).room().totalRounds()).isEqualTo(6);
        round = next(code, round);
        assertThat(round.round().review()).isTrue();
        assertThat(round.round().number()).isEqualTo(6);
        assertThat(round.prompt()).isEqualTo("windy");
        assertThat(submitWord(code, round, true).room().stars()).isEqualTo(3);
        var finished = next(code, round);
        assertThat(finished.room().state()).isEqualTo(FINISHED);
        assertThat(finished.room().totalRounds()).isEqualTo(6);
    }

    private RoomView.Child submitWord(String code, RoomView.Teacher current, boolean correct) {
        var round = current.round();
        var choice = round.options().stream()
            .filter(option -> current.prompt().equals(round.labels().get(option)) == correct).findFirst().orElseThrow();
        return (RoomView.Child) rooms.choose(code, "first", round.roundId(), round.attemptId(), choice);
    }

    private RoomView.Teacher next(String code, RoomView.Teacher view) {
        return (RoomView.Teacher) rooms.command(code, "teacher", NEXT, view.round().roundId(), view.round().attemptId());
    }

    @Test
    void reportKeepsTheFirstSubmittedAnswerAndRanksDifficultWordsByDistinctChildren() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM, "Nông trại", "Mai")).room().code();
        Instant firstJoined = clock.instant();
        rooms.join(code, "first", "rabbit", "An");
        rooms.join(code, "second", "duck", "Bảo");
        var round = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        assertThat(round.report()).isNull();
        assertError("INVALID_STATE", () -> rooms.reviewLesson(code, "teacher"));
        rooms.choose(code, "first", round.round().roundId(), round.round().attemptId(), "cow");
        rooms.choose(code, "first", round.round().roundId(), round.round().attemptId(), "cow");
        rooms.choose(code, "second", round.round().roundId(), round.round().attemptId(), "pig");
        round = (RoomView.Teacher) rooms.command(code, "teacher", RETRY, round.round().roundId(), round.round().attemptId());
        rooms.choose(code, "first", round.round().roundId(), round.round().attemptId(), "duck");
        rooms.choose(code, "second", round.round().roundId(), round.round().attemptId(), "duck");

        clock.advance(Duration.ofMinutes(10));
        round = next(code, round);
        rooms.join(code, "late", "pig", "Linh");
        rooms.choose(code, "first", round.round().roundId(), round.round().attemptId(), "cow");
        rooms.choose(code, "second", round.round().roundId(), round.round().attemptId(), "pig");
        rooms.choose(code, "late", round.round().roundId(), round.round().attemptId(), "cow");
        rooms.command(code, "teacher", KICK, null, null, "duck");
        rooms.join(code, "second", "goat", "Gia Bảo");

        round = next(code, round);
        rooms.choose(code, "first", round.round().roundId(), round.round().attemptId(), "pig");
        rooms.choose(code, "late", round.round().roundId(), round.round().attemptId(), "cow");
        rooms.command(code, "teacher", REVEAL, round.round().roundId(), round.round().attemptId());
        var finished = next(code, round);
        assertThat(finished.room().state()).isEqualTo(FINISHED);
        var report = finished.report();
        assertThat(report.totalWords()).isEqualTo(3);
        assertThat(report.players()).extracting(RoomView.PlayerResult::firstCorrect).containsExactly(2, 0, 1);
        assertThat(report.players()).extracting(RoomView.PlayerResult::joinedAt)
            .containsExactly(firstJoined, firstJoined, clock.instant());
        var rejoined = report.players().get(1);
        assertThat(rejoined.avatar()).isEqualTo("goat");
        assertThat(rejoined.name()).isEqualTo("Gia Bảo");
        assertThat(rejoined.mistakes()).extracting(RoomView.Word::word).containsExactly("duck", "cow");
        assertThat(report.hardWords()).containsExactly(
            new RoomView.HardWord(new RoomView.Word("duck", "Vịt"), 2),
            new RoomView.HardWord(new RoomView.Word("pig", "Heo"), 1));
        assertThat(((RoomView.Teacher) rooms.snapshot(code, "teacher")).report()).isEqualTo(report);
        assertError("TEACHER_ONLY", () -> rooms.reviewLesson(code, "first"));
        var review = rooms.reviewLesson(code, "teacher");
        assertThat(review.cards()).containsExactly(FARM.cards().getFirst(), FARM.cards().getLast());
        assertThat(rooms.reviewLesson(code, "teacher").id()).isEqualTo(review.id());
        rooms.command(code, "teacher", CLOSE, null, null);
        assertThat(rooms.snapshot(code, "teacher")).isInstanceOf(RoomView.Ended.class);
        assertError("ROOM_CLOSED", () -> rooms.reviewLesson(code, "teacher"));
    }

    @Test
    void finishedReportExpiresWithTheRoom() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "first", "rabbit");
        var view = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        for (int index = 0; index < 3; index++) {
            rooms.command(code, "teacher", REVEAL, view.round().roundId(), view.round().attemptId());
            view = next(code, view);
        }
        assertThat(view.report()).isNotNull();
        clock.advance(Duration.ofHours(2));
        rooms.expireRooms();
        assertThat(((RoomView.Ended) rooms.snapshot(code, "teacher")).reason()).isEqualTo("ROOM_EXPIRED");
        assertError("ROOM_EXPIRED", () -> rooms.reviewLesson(code, "teacher"));
    }

    @Test
    void runsThreeRoundsAndRewardsEachRoundOnlyWhenEnoughChildrenAnswerCorrectly() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        assertError("NO_PLAYERS", () -> rooms.command(code, "teacher", START, null, null));
        rooms.join(code, "first", "rabbit");
        rooms.join(code, "second", "duck");
        var first = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        assertThat(first.room().state()).isEqualTo(ROUND_OPEN);
        String roundId = first.round().roundId();
        var attemptId = first.round().attemptId();
        var choice = (RoomView.Child) rooms.choose(code, "first", roundId, attemptId, "cow");
        assertThat(choice.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(choice.room().submittedCount()).isEqualTo(1);
        assertThat(choice.correct()).isNull();
        assertThat(choice.answer()).isNull();
        var repeat = (RoomView.Child) rooms.choose(code, "first", roundId, attemptId, "cow");
        assertThat(repeat.room().revision()).isEqualTo(choice.room().revision());
        assertError("ALREADY_CHOSEN", () -> rooms.choose(code, "first", roundId, attemptId, "duck"));
        var last = (RoomView.Child) rooms.choose(code, "second", roundId, attemptId, "pig");
        assertThat(last.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(last.answer()).isEqualTo("duck");
        assertThat(last.correct()).isFalse();
        var revealed = (RoomView.Teacher) rooms.snapshot(code, "teacher");
        assertThat(revealed.room().stars()).isZero();
        assertThat(revealed.players().getFirst().correct()).isFalse();
        var retry = (RoomView.Teacher) rooms.command(code, "teacher", RETRY, roundId, attemptId);
        assertThat(retry.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(retry.round().attemptId()).isNotEqualTo(attemptId);
        assertThat(retry.players().getFirst().selection()).isNull();
        assertError("STALE_ATTEMPT", () -> rooms.choose(code, "first", roundId, attemptId, "duck"));
        rooms.choose(code, "first", roundId, retry.round().attemptId(), "duck");
        rooms.choose(code, "second", roundId, retry.round().attemptId(), "cow");
        var secondReveal = (RoomView.Teacher) rooms.snapshot(code, "teacher");
        assertThat(secondReveal.room().stars()).isEqualTo(1);

        var view = secondReveal;
        for (int round = 2; round <= 3; round++) {
            view = (RoomView.Teacher) rooms.command(code, "teacher", NEXT,
                view.round().roundId(), view.round().attemptId());
            assertThat(view.round().number()).isEqualTo(round);
            String answer = FARM.questions().get(round - 1).answer();
            rooms.choose(code, "first", view.round().roundId(), view.round().attemptId(), answer);
            rooms.choose(code, "second", view.round().roundId(), view.round().attemptId(), answer);
            view = (RoomView.Teacher) rooms.snapshot(code, "teacher");
            assertThat(view.room().stars()).isEqualTo(round);
        }
        var finished = (RoomView.Teacher) rooms.command(code, "teacher", NEXT,
            view.round().roundId(), view.round().attemptId());
        assertThat(finished.room().state()).isEqualTo(FINISHED);
        assertThat(((RoomView.Child) rooms.snapshot(code, "first")).room().stars()).isEqualTo(3);
        assertError("ROOM_FINISHED", () -> rooms.join(code, "late", "goat"));
        assertThat(((RoomView.Ended) rooms.command(code, "teacher", CLOSE, null, null)).reason())
            .isEqualTo("ROOM_CLOSED");
        assertError("ROOM_CLOSED", () -> rooms.join(code, "late", "goat"));
    }

    @Test
    void lateJoinAndRefreshUseTheCurrentAttemptAndExistingAvatar() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "first", "rabbit");
        var round = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        var late = (RoomView.Child) rooms.join(code, "late", "goat");
        assertThat(late.round()).isEqualTo(round);
        rooms.choose(code, "late", round.roundId(), round.attemptId(), "duck");
        var refresh = (RoomView.Child) rooms.join(code, "late", "pig");
        assertThat(refresh.avatar()).isEqualTo("goat");
        assertThat(refresh.selection()).isEqualTo("duck");
        assertThat(refresh.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(refresh.room().playerCount()).isEqualTo(2);
        assertThat(refresh.correct()).isNull();
        assertThat(((RoomView.Teacher) rooms.snapshot(code, "teacher")).players()).hasSize(2);
        rooms.join(code, "third", "pig");
        rooms.choose(code, "first", round.roundId(), round.attemptId(), "pig");
        var revealed = (RoomView.Child) rooms.choose(code, "third", round.roundId(), round.attemptId(), "cow");
        assertThat(revealed.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(revealed.room().playerCount()).isEqualTo(3);
        assertThat(revealed.room().stars()).isZero();
    }

    @Test
    void teacherCanRevealWithSkippedPlayersOrBeforeAnyChoice() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "first", "rabbit");
        rooms.join(code, "second", "cow");
        var round = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        assertError("TEACHER_ONLY", () -> rooms.command(code, "first", REVEAL, round.roundId(), round.attemptId()));
        var empty = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId());
        assertThat(empty.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(empty.room().stars()).isZero();
        assertThat(empty.room().submittedCount()).isZero();
        var retry = ((RoomView.Teacher) rooms.command(code, "teacher", RETRY, round.roundId(), round.attemptId())).round();
        assertError("STALE_ATTEMPT", () -> rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId()));
        rooms.choose(code, "first", retry.roundId(), retry.attemptId(), "duck");
        var early = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, retry.roundId(), retry.attemptId());
        assertThat(early.room().stars()).isEqualTo(1);
        assertThat(early.room().submittedCount()).isEqualTo(1);
        var skipped = (RoomView.Child) rooms.snapshot(code, "second");
        assertThat(skipped.answer()).isEqualTo("duck");
        assertThat(skipped.correct()).isNull();
        assertThat(skipped.selection()).isNull();
        assertError("INVALID_STATE", () -> rooms.choose(code, "second", retry.roundId(), retry.attemptId(), "duck"));
        var again = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, retry.roundId(), retry.attemptId());
        assertThat(again.room().revision()).isEqualTo(early.room().revision());

        var secondRetry = ((RoomView.Teacher) rooms.command(code, "teacher", RETRY, retry.roundId(), retry.attemptId())).round();
        rooms.choose(code, "first", secondRetry.roundId(), secondRetry.attemptId(), "duck");
        var allCorrect = (RoomView.Child) rooms.choose(code, "second", secondRetry.roundId(), secondRetry.attemptId(), "duck");
        assertThat(allCorrect.room().stars()).isEqualTo(1);
        var thirdRetry = ((RoomView.Teacher) rooms.command(code, "teacher", RETRY,
            secondRetry.roundId(), secondRetry.attemptId())).round();
        var noneCorrect = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, thirdRetry.roundId(), thirdRetry.attemptId());
        assertThat(noneCorrect.room().stars()).isEqualTo(1);
    }

    @Test
    void kickingLastChildWhoHasNotChosenRevealsForRemainingPlayers() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "first", "rabbit");
        rooms.join(code, "second", "duck");
        rooms.join(code, "third", "pig");
        var round = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        rooms.choose(code, "first", round.roundId(), round.attemptId(), "duck");
        rooms.choose(code, "third", round.roundId(), round.attemptId(), "cow");
        assertError("TEACHER_ONLY", () -> rooms.command(code, "first", KICK, null, null, "duck"));
        assertError("PLAYER_NOT_FOUND", () -> rooms.command(code, "teacher", KICK, null, null, "horse"));
        var afterRemovingSubmitter = (RoomView.Teacher) rooms.command(code, "teacher", KICK, null, null, "pig");
        assertThat(afterRemovingSubmitter.room().submittedCount()).isEqualTo(1);
        assertThat(afterRemovingSubmitter.room().state()).isEqualTo(ROUND_OPEN);

        int eventCount = updates.size();
        var revealed = (RoomView.Teacher) rooms.command(code, "teacher", KICK, null, null, "duck");
        assertThat(updates).hasSize(eventCount + 1);
        assertThat(revealed.room().revision()).isEqualTo(afterRemovingSubmitter.room().revision() + 1);
        assertThat(revealed.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(revealed.room().stars()).isEqualTo(1);
        var removed = (RoomView.Guest) rooms.snapshot(code, "second");
        assertThat(removed.reason()).isEqualTo("PLAYER_REMOVED");
        assertThat(removed.avatars()).contains("duck");
        assertError("CHILD_ONLY", () -> rooms.choose(code, "second", round.roundId(), round.attemptId(), "duck"));
        var rejoined = (RoomView.Child) rooms.join(code, "second", "goat");
        assertThat(rejoined.avatar()).isEqualTo("goat");
        assertThat(rejoined.selection()).isNull();
    }

    @Test
    void removingTheOnlyChildOpensTheAnswerWithoutAwardingAStar() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "first", "rabbit");
        rooms.command(code, "teacher", START, null, null);
        var kicked = (RoomView.Teacher) rooms.command(code, "teacher", KICK, null, null, "rabbit");
        assertThat(kicked.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(kicked.room().playerCount()).isZero();
        assertThat(kicked.room().stars()).isZero();
    }

    @Test
    void childrenCanChangeToFreeAvatarsAndSetTheirNameInLobby() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        var joined = (RoomView.Child) rooms.join(code, "first", "rabbit", " \u00a0 ");
        assertThat(joined.name()).isNull();
        assertThat(joined.avatars()).contains("goat").doesNotContain("rabbit");
        rooms.join(code, "second", "duck");
        assertError("AVATAR_TAKEN", () -> rooms.changeAvatar(code, "first", "duck"));
        assertError("CHILD_ONLY", () -> rooms.changeAvatar(code, "teacher", "horse"));
        assertError("TEACHER_ONLY", () -> rooms.rename(code, "second", "rabbit", "An"));
        assertError("INVALID_DISPLAY_NAME", () -> rooms.rename(code, "teacher", "rabbit", "a".repeat(33)));
        var named = (RoomView.Child) rooms.setOwnName(code, "first", " Minh ");
        var switched = (RoomView.Child) rooms.changeAvatar(code, "first", "goat");
        assertThat(switched.name()).isEqualTo(named.name()).isEqualTo("Minh");
        assertThat(switched.avatar()).isEqualTo("goat");
        assertThat(switched.avatars()).contains("rabbit").doesNotContain("goat", "duck");
        assertThat(switched.room().revision()).isEqualTo(named.room().revision() + 1);
        var renamed = (RoomView.Teacher) rooms.rename(code, "teacher", "goat", "  Tú Anh  ");
        assertThat(renamed.players().getFirst().name()).isEqualTo("Tú Anh");
        assertThat(renamed.room().revision()).isEqualTo(switched.room().revision() + 1);
        assertThat(((RoomView.Child) rooms.snapshot(code, "first")).name()).isEqualTo("Tú Anh");
        rooms.command(code, "teacher", START, null, null);
        assertError("INVALID_STATE", () -> rooms.changeAvatar(code, "first", "rabbit"));
        assertError("INVALID_STATE", () -> rooms.setOwnName(code, "first", "Minh"));
        assertThat(((RoomView.Teacher) rooms.rename(code, "teacher", "goat", " ")).players().getFirst().name()).isNull();
    }

    @Test
    void onlyOneRequestClaimsAnAvatarOrTheFinalSeat() throws Exception {
        // The event sink is intentionally a no-op for concurrent activity.
        var concurrentRooms = new RoomService(clock, Duration.ofHours(2), event -> {});
        String code = ((RoomView.Teacher) concurrentRooms.create("teacher", FARM)).room().code();
        assertThat(race(
            () -> joinResult(concurrentRooms, code, "a", "rabbit"),
            () -> joinResult(concurrentRooms, code, "b", "rabbit")))
            .containsExactlyInAnyOrder("JOINED", "AVATAR_TAKEN");
        concurrentRooms.join(code, "c", "duck");
        concurrentRooms.join(code, "d", "cow");
        concurrentRooms.join(code, "e", "pig");
        concurrentRooms.join(code, "f", "sheep");
        assertThat(race(
            () -> joinResult(concurrentRooms, code, "g", "chick"),
            () -> joinResult(concurrentRooms, code, "h", "horse")))
            .containsExactlyInAnyOrder("JOINED", "ROOM_FULL");
        assertThat(((RoomView.Teacher) concurrentRooms.snapshot(code, "teacher")).players()).hasSize(6);
    }

    @Test
    void expiresActiveRoomsAndRemovesTheirData() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "first", "rabbit");
        int events = updates.size();
        clock.advance(Duration.ofHours(2));
        rooms.expireRooms();
        assertThat(updates).hasSize(events + 1);
        assertThat(((RoomView.Ended) rooms.snapshot(code, "teacher")).reason()).isEqualTo("ROOM_EXPIRED");
        assertError("ROOM_EXPIRED", () -> rooms.join(code, "late", "goat"));
        clock.advance(Duration.ofHours(2));
        rooms.expireRooms();
        assertError("ROOM_NOT_FOUND", () -> rooms.snapshot(code, "teacher"));
    }

    @Test
    void customVocabularyHasOneRoundPerWordAndRevealsOnlyTheCurrentAnswer() {
        var entries = List.of(
            new GameDeck.Entry("apple", "🍎", null), new GameDeck.Entry("banana", "🍌", null),
            new GameDeck.Entry("orange", "🍊", null), new GameDeck.Entry("star", "⭐", null));
        var deck = GameDeck.prepare(GameDeck.Mode.LISTEN_PICTURE, entries);
        var created = (RoomView.Teacher) rooms.create("teacher", deck);
        assertThat(created.room().totalRounds()).isEqualTo(4);
        String code = created.room().code();
        rooms.join(code, "first", "rabbit");
        var teacher = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var seen = new ArrayList<String>();
        for (int number = 1; number <= 4; number++) {
            var child = (RoomView.Child) rooms.snapshot(code, "first");
            assertThat(child.room().mode()).isEqualTo(GameDeck.Mode.LISTEN_PICTURE);
            assertThat(child.round().number()).isEqualTo(number);
            assertThat(child.round().labels()).hasSize(3);
            assertThat(child.round().clue()).isNull();
            assertThat(child.answerWord()).isNull();
            assertThat(child.answer()).isNull();
            var round = teacher.round();
            String correct = deck.questions().get(number - 1).answer();
            var revealed = (RoomView.Child) rooms.choose(code, "first", round.roundId(), round.attemptId(), correct);
            assertThat(revealed.answerWord()).isEqualTo(teacher.prompt());
            assertThat(revealed.answer()).isEqualTo(correct);
            assertThat(revealed.room().stars()).isEqualTo(number);
            seen.add(revealed.answerWord());
            teacher = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId());
        }
        assertThat(teacher.room().state()).isEqualTo(FINISHED);
        assertThat(seen).containsExactlyInAnyOrder("apple", "banana", "orange", "star");
    }

    @Test
    void concurrentLastChoicesRevealOnce() throws Exception {
        var parallelRooms = new RoomService(clock, Duration.ofHours(2), event -> {});
        String code = ((RoomView.Teacher) parallelRooms.create("teacher", FARM)).room().code();
        parallelRooms.join(code, "first", "rabbit");
        parallelRooms.join(code, "second", "duck");
        var round = ((RoomView.Teacher) parallelRooms.command(code, "teacher", START, null, null)).round();
        assertThat(race(
            () -> ((RoomView.Child) parallelRooms.choose(code, "first", round.roundId(), round.attemptId(), "duck")).room().state().name(),
            () -> ((RoomView.Child) parallelRooms.choose(code, "second", round.roundId(), round.attemptId(), "cow")).room().state().name()))
            .containsExactlyInAnyOrder("ROUND_OPEN", "ROUND_REVEALED");
        var revealed = (RoomView.Teacher) parallelRooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId());
        assertThat(revealed.room().stars()).isEqualTo(1);
        assertThat(revealed.room().submittedCount()).isEqualTo(2);
    }

    @Test
    void rejectsAmbiguousOrIncompleteVocabulary() {
        var apple = new GameDeck.Entry("apple", "🍎", "Quả táo");
        var orange = new GameDeck.Entry("orange", "🍊", "Quả cam");
        assertError("VOCABULARY_SIZE", () -> GameDeck.prepare(GameDeck.Mode.LISTEN_PICTURE, List.of(apple, orange)));
        assertError("VOCABULARY_PICTURE", () -> GameDeck.prepare(GameDeck.Mode.PICTURE_WORD,
            List.of(apple, orange, new GameDeck.Entry("banana", "a picture", "Quả chuối"))));
        assertError("DUPLICATE_WORD", () -> GameDeck.prepare(GameDeck.Mode.MEANING_WORD,
            List.of(apple, orange, new GameDeck.Entry(" APPLE ", "🍏", "Táo xanh"))));
        assertError("DUPLICATE_PICTURE", () -> GameDeck.prepare(GameDeck.Mode.PICTURE_WORD,
            List.of(apple, orange, new GameDeck.Entry("red apple", "🍎", "Táo đỏ"))));
        assertError("DUPLICATE_MEANING", () -> GameDeck.prepare(GameDeck.Mode.MEANING_WORD,
            List.of(apple, orange, new GameDeck.Entry("red apple", "🍏", " quả  táo "))));
    }

    private static List<String> race(Callable<String> first, Callable<String> second) throws Exception {
        try (var pool = Executors.newFixedThreadPool(2)) {
            var start = new CountDownLatch(1);
            var left = pool.submit(() -> { start.await(); return first.call(); });
            var right = pool.submit(() -> { start.await(); return second.call(); });
            start.countDown();
            return List.of(left.get(), right.get());
        }
    }

    private static String joinResult(RoomService rooms, String code, String session, String avatar) {
        try {
            rooms.join(code, session, avatar);
            return "JOINED";
        } catch (RoomError error) {
            return error.code;
        }
    }

    private static void assertError(String code, org.junit.jupiter.api.function.Executable action) {
        assertThatThrownBy(action::execute).isInstanceOf(RoomError.class).hasMessage(code);
    }

    private static final class TestClock extends Clock {
        private Instant time = Instant.parse("2026-01-01T00:00:00Z");
        void advance(Duration interval) { time = time.plus(interval); }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(time, zone); }
        @Override public Instant instant() { return time; }
    }
}
