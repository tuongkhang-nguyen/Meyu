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
    private final RoomService rooms = new RoomService(clock, Duration.ofHours(2),
        Duration.ZERO, updates::add);

    @Test
    void teacherSpeakingBlocksChoicesWithoutMovingTheOriginalChoiceWindow() {
        var timed = new RoomService(clock, Duration.ofHours(2), Duration.ofSeconds(3), updates::add);
        String code = ((RoomView.Teacher) timed.create("teacher", FARM)).room().code();
        timed.join(code, "child", "rabbit", "An");
        var open = (RoomView.Teacher) timed.command(code, "teacher", START, null, null);
        var round = open.round();
        UUID step = round.attemptId();
        long version = open.room().pauseVersion();
        assertError("TEACHER_ONLY", () -> timed.setTeacherSpeaking(code, "child", true, step, version));

        var paused = (RoomView.Teacher) timed.setTeacherSpeaking(code, "teacher", true, step, version);
        assertThat(paused.room().teacherSpeaking()).isTrue();
        assertThat(paused.room().timing().choicesOpenAt()).isEqualTo(open.room().timing().choicesOpenAt());
        assertError("TEACHER_SPEAKING", () -> timed.choose(code, "child", round.roundId(), step, "duck"));

        var resumed = (RoomView.Teacher) timed.setTeacherSpeaking(code, "teacher", false, step, paused.room().pauseVersion());
        assertThat(resumed.room().teacherSpeaking()).isFalse();
        assertError("ROUND_NOT_READY", () -> timed.choose(code, "child", round.roundId(), step, "duck"));
        assertError("STALE_PAUSE", () -> timed.setTeacherSpeaking(code, "teacher", true, step, version));
        clock.advance(Duration.ofSeconds(3));
        timed.choose(code, "child", round.roundId(), step, "duck");
        timed.setTeacherSpeaking(code, "teacher", true, step, resumed.room().pauseVersion());
        var revealed = (RoomView.Teacher) timed.command(code, "teacher", REVEAL, round.roundId(), step);
        assertThat(revealed.room().teacherSpeaking()).isFalse();
        assertThat(revealed.room().stars()).isOne();
        assertError("INVALID_STATE", () -> timed.setTeacherSpeaking(code, "teacher", true, step, revealed.room().pauseVersion()));
    }

    @Test
    void teacherSpeakingExpiresWithOrWithoutTeacherHeartbeats() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "child", "rabbit", "An");
        var open = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        UUID step = open.round().attemptId();
        var paused = (RoomView.Teacher) rooms.setTeacherSpeaking(code, "teacher", true, step, open.room().pauseVersion());
        for (int i = 0; i < 5; i++) {
            clock.advance(Duration.ofSeconds(20));
            assertThat(((RoomView.Teacher) rooms.heartbeat(code, "teacher")).room().teacherSpeaking()).isTrue();
        }
        clock.advance(Duration.ofSeconds(19));
        var duplicate = (RoomView.Teacher) rooms.setTeacherSpeaking(code, "teacher", true, step, open.room().pauseVersion());
        assertThat(duplicate.room().revision()).isEqualTo(paused.room().revision());
        clock.advance(Duration.ofSeconds(1));
        rooms.tickRooms();
        var expired = (RoomView.Child) rooms.snapshot(code, "child");
        assertThat(expired.room().teacherSpeaking()).isFalse();
        assertThat(expired.room().revision()).isEqualTo(paused.room().revision() + 1);

        rooms.setTeacherSpeaking(code, "teacher", true, step, expired.room().pauseVersion());
        clock.advance(Duration.ofSeconds(29));
        assertThat(((RoomView.Child) rooms.heartbeat(code, "child")).room().teacherSpeaking()).isTrue();
        assertThat(((RoomView.Teacher) rooms.snapshot(code, "teacher")).room().teacherSpeaking()).isTrue();
        clock.advance(Duration.ofSeconds(1));
        rooms.tickRooms();
        assertThat(((RoomView.Child) rooms.snapshot(code, "child")).room().teacherSpeaking()).isFalse();
    }

    @Test
    void teacherCanPauseAnIntroductionButNotAnActiveSpeakingOrRelayTurn() {
        var decks = List.of(
            GameDeck.build(GameDeck.Mode.SAY_IT, 0, FARM.cards(), false),
            GameDeck.build(GameDeck.Mode.RELAY, 2, List.of(FARM.cards().get(0), FARM.cards().get(1),
                FARM.cards().get(2), new Lesson.Card("horse", "Ngựa", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a7"), "")), false));
        for (GameDeck deck : decks) {
            String code = ((RoomView.Teacher) rooms.create("teacher", deck, null, null, true)).room().code();
            rooms.join(code, "an", "rabbit", "An");
            rooms.join(code, "bao", "duck", "Bảo");
            var intro = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
            var paused = (RoomView.Teacher) rooms.setTeacherSpeaking(code, "teacher", true, intro.intro().stepId(),
                intro.room().pauseVersion());
            var next = (RoomView.Teacher) rooms.command(code, "teacher", INTRO_NEXT, null, intro.intro().stepId());
            assertThat(paused.room().teacherSpeaking()).isTrue();
            assertThat(next.room().teacherSpeaking()).isFalse();
            var round = (RoomView.Teacher) rooms.command(code, "teacher", SKIP_INTRO, null, next.intro().stepId());
            assertError("INVALID_STATE", () -> rooms.setTeacherSpeaking(code, "teacher", true,
                round.round().attemptId(), round.room().pauseVersion()));
        }
    }

    @Test
    void rejoinMovesTheSameSeatAndResultsEvenInAFullRoom() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "old", "rabbit", "An");
        var seat = ((RoomView.Teacher) rooms.snapshot(code, "teacher")).players().getFirst();
        for (int i = 0; i < 5; i++) rooms.join(code, "p" + i, "duck", "Bé " + i);
        var round = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        rooms.choose(code, "old", round.roundId(), round.attemptId(), "duck");
        rooms.choose(code, "p0", round.roundId(), round.attemptId(), "duck");
        rooms.choose(code, "p1", round.roundId(), round.attemptId(), "duck");
        rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId());
        assertError("TEACHER_ONLY", () -> rooms.issueRejoinCode(code, "old", seat.id()));
        var ticket = rooms.issueRejoinCode(code, "teacher", seat.id());
        assertError("REJOIN_ALREADY_JOINED", () -> rooms.rejoin(code, "p2", ticket.code()));
        var moved = (RoomView.Child) rooms.rejoin(code, "new", ticket.code());
        assertThat(moved.name()).isEqualTo("An");
        assertThat(moved.avatar()).isEqualTo("rabbit");
        assertThat(moved.selection()).isEqualTo("duck");
        assertThat(moved.room().playerCount()).isEqualTo(6);
        assertThat(moved.room().stars()).isOne();
        assertThat(((RoomView.Teacher) rooms.snapshot(code, "teacher")).players().getFirst().id()).isEqualTo(seat.id());
        assertThat(rooms.snapshot(code, "old")).isInstanceOf(RoomView.Guest.class);
        assertError("CHILD_ONLY", () -> rooms.choose(code, "old", round.roundId(), round.attemptId(), "duck"));
        assertError("REJOIN_INVALID", () -> rooms.rejoin(code, "third", ticket.code()));

        var second = ((RoomView.Teacher) rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId())).round();
        var third = ((RoomView.Teacher) rooms.command(code, "teacher", SKIP_ROUND, second.roundId(), second.attemptId())).round();
        rooms.command(code, "teacher", SKIP_ROUND, third.roundId(), third.attemptId());
        var finished = (RoomView.Child) rooms.snapshot(code, "new");
        var finishedTicket = rooms.issueRejoinCode(code, "teacher", seat.id());
        var finishedMoved = (RoomView.Child) rooms.rejoin(code, "last-browser", finishedTicket.code());
        assertThat(finishedMoved.result()).isEqualTo(finished.result());
        assertThat(finishedMoved.result().correctCount()).isOne();
    }

    @Test
    void rejoinRejectsExpiredReplacedAndRemovedTicketsAndLimitsFailedTries() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "old", "rabbit", "An");
        UUID player = ((RoomView.Teacher) rooms.snapshot(code, "teacher")).players().getFirst().id();
        var expired = rooms.issueRejoinCode(code, "teacher", player);
        clock.advance(Duration.ofMinutes(3));
        assertError("REJOIN_INVALID", () -> rooms.rejoin(code, "new", expired.code()));
        var replaced = rooms.issueRejoinCode(code, "teacher", player);
        var current = rooms.issueRejoinCode(code, "teacher", player);
        assertError("REJOIN_INVALID", () -> rooms.rejoin(code, "new", replaced.code()));
        for (int i = 0; i < 13; i++) {
            String session = "guess-" + i;
            assertError("REJOIN_INVALID", () -> rooms.rejoin(code, session, "invalid"));
        }
        assertError("REJOIN_LIMIT", () -> rooms.rejoin(code, "new", current.code()));
        clock.advance(Duration.ofMinutes(1));
        assertThat(rooms.rejoin(code, "new", current.code())).isInstanceOf(RoomView.Child.class);
        var removed = rooms.issueRejoinCode(code, "teacher", player);
        rooms.command(code, "teacher", KICK, null, null, player.toString());
        assertError("REJOIN_INVALID", () -> rooms.rejoin(code, "third", removed.code()));
    }

    @Test
    void teacherCanExtendJustBeforeExpiryUpToTwoMoreHours() {
        var initial = ((RoomView.Teacher) rooms.create("teacher", FARM)).room();
        String code = initial.code();
        Instant expiresAt = initial.expiresAt();
        rooms.join(code, "child", "rabbit", "An");
        assertError("TEACHER_ONLY", () -> rooms.extend(code, "child", expiresAt));
        assertThat(((RoomView.Child) rooms.snapshot(code, "child")).room().expiresAt()).isEqualTo(expiresAt);

        clock.advance(Duration.ofHours(2).minusMillis(1));
        var first = ((RoomView.Teacher) rooms.extend(code, "teacher", expiresAt)).room();
        assertThat(first.expiresAt()).isEqualTo(expiresAt.plus(Duration.ofHours(1)));
        assertThat(((RoomView.Teacher) rooms.extend(code, "teacher", expiresAt)).room()).isEqualTo(first);
        clock.advance(Duration.ofHours(1));
        var second = ((RoomView.Teacher) rooms.extend(code, "teacher", first.expiresAt())).room();
        assertThat(second.expiresAt()).isEqualTo(expiresAt.plus(Duration.ofHours(2)));
        assertThat(second.canExtend()).isFalse();
        assertError("ROOM_EXTENSION_LIMIT", () -> rooms.extend(code, "teacher", second.expiresAt()));
        assertThat(rooms.snapshot(code, "child")).isInstanceOf(RoomView.Child.class);

        clock.advance(Duration.ofHours(1).plusMillis(1));
        rooms.tickRooms();
        var ended = (RoomView.Ended) rooms.snapshot(code, "child");
        assertThat(ended.reason()).isEqualTo("ROOM_EXPIRED");
        assertError("ROOM_EXPIRED", () -> rooms.extend(code, "teacher", second.expiresAt()));
    }

    @Test
    void screenPreviewIsPrivateAndGuidanceIsAcknowledgedOnlyWhenShown() {
        var created = (RoomView.Teacher) rooms.create("teacher", FARM);
        String code = created.room().code();
        UUID gameId = created.room().gameId();
        rooms.join(code, "an", "rabbit", "An");
        rooms.join(code, "bao", "duck", "Bảo");
        var roster = ((RoomView.Teacher) rooms.snapshot(code, "teacher")).players();
        UUID playerId = roster.getFirst().id();

        assertError("TEACHER_ONLY", () -> rooms.screens(code, "bao"));
        assertError("TEACHER_ONLY", () -> rooms.screen(code, "bao", playerId));
        assertError("TEACHER_ONLY", () -> rooms.support(code, "bao", playerId, gameId, RoomView.ScreenAction.RETURN));
        assertError("CHILD_ONLY", () -> rooms.updateScreen(code, "guest", gameId, RoomView.ScreenPanel.MAIN, true, 360, null));
        assertError("INVALID_REQUEST", () -> rooms.updateScreen(code, "an", gameId, RoomView.ScreenPanel.MAIN, true, 0, null));
        assertThat(rooms.screens(code, "teacher").getFirst().status()).isEqualTo(RoomView.ScreenStatus.UNKNOWN);

        rooms.updateScreen(code, "an", gameId, RoomView.ScreenPanel.NAME, false, 360, null);
        var preview = rooms.screen(code, "teacher", playerId);
        assertThat(preview.view().name()).isEqualTo("An");
        assertThat(preview.screen().status()).isEqualTo(RoomView.ScreenStatus.BACKGROUND);
        assertThat(preview.screen().panel()).isEqualTo(RoomView.ScreenPanel.NAME);
        assertThat(preview.screen().width()).isEqualTo(360);
        rooms.support(code, "teacher", playerId, gameId, RoomView.ScreenAction.RETURN);
        var help = ((RoomView.Child) rooms.snapshot(code, "an")).screenHelp();
        assertThat(help.action()).isEqualTo(RoomView.ScreenAction.RETURN);
        assertThat(((RoomView.Child) rooms.snapshot(code, "bao")).screenHelp()).isNull();
        rooms.updateScreen(code, "an", gameId, RoomView.ScreenPanel.MAIN, false, 360, help.id());
        assertThat(rooms.screens(code, "teacher").getFirst().helpShown()).isFalse();
        rooms.updateScreen(code, "an", gameId, RoomView.ScreenPanel.MAIN, true, 360, help.id());
        assertThat(rooms.screens(code, "teacher").getFirst().helpShown()).isTrue();

        var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        rooms.choose(code, "bao", started.round().roundId(), started.round().attemptId(), "cow");
        rooms.updateScreen(code, "an", gameId, RoomView.ScreenPanel.NAME, true, 360, null);
        var playing = rooms.screen(code, "teacher", playerId);
        assertThat(playing.view().selection()).isNull();
        assertThat(playing.view().answer()).isNull();
        assertThat(playing.screen().panel()).isEqualTo(RoomView.ScreenPanel.MAIN);
        clock.advance(Duration.ofSeconds(61));
        assertThat(rooms.screens(code, "teacher").getFirst().status()).isEqualTo(RoomView.ScreenStatus.STALE);
        assertThat(((RoomView.Child) rooms.snapshot(code, "an")).screenHelp()).isNull();
        rooms.command(code, "teacher", KICK, null, null, playerId.toString());
        assertError("PLAYER_NOT_FOUND", () -> rooms.screen(code, "teacher", playerId));
        rooms.command(code, "teacher", CLOSE, null, null);
        assertError("ROOM_CLOSED", () -> rooms.screens(code, "teacher"));
    }

    @Test
    void choicesOpenTogetherAndOnlyTheTeacherCanRevealOrAdvance() {
        var timed = new RoomService(clock, Duration.ofHours(2), Duration.ofSeconds(3), updates::add);
        String code = ((RoomView.Teacher) timed.create("teacher", FARM)).room().code();
        timed.join(code, "fast", "rabbit", "fast");
        timed.join(code, "slow", "cow", "slow");
        var started = (RoomView.Teacher) timed.command(code, "teacher", START, null, null);
        var first = started.round();
        assertThat(started.room().timing().choicesOpenAt()).isEqualTo(clock.millis() + 3_000);
        assertError("ROUND_NOT_READY", () -> timed.choose(code, "fast", first.roundId(), first.attemptId(), "duck"));

        clock.advance(Duration.ofSeconds(3));
        var fast = (RoomView.Child) timed.choose(code, "fast", first.roundId(), first.attemptId(), "duck");
        assertThat(fast.correct()).isNull();
        assertThat(fast.answer()).isNull();
        clock.advance(Duration.ofSeconds(20));
        timed.tickRooms();
        var slow = (RoomView.Child) timed.choose(code, "slow", first.roundId(), first.attemptId(), "cow");
        assertThat(slow.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(slow.correct()).isNull();
        assertThat(slow.answer()).isNull();

        assertError("TEACHER_ONLY", () -> timed.command(code, "fast", REVEAL, first.roundId(), first.attemptId()));
        timed.command(code, "teacher", REVEAL, first.roundId(), first.attemptId());
        var result = (RoomView.Child) timed.snapshot(code, "fast");
        assertThat(result.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(result.answer()).isEqualTo("duck");
        assertThat(result.correct()).isTrue();
        assertThat(((RoomView.Child) timed.snapshot(code, "slow")).correct()).isFalse();
        assertThat(result.room().stars()).isEqualTo(1);
        assertThat(result.room().timing()).isNull();

        clock.advance(Duration.ofMinutes(1));
        timed.tickRooms();
        assertThat(timed.snapshot(code, "fast")).isEqualTo(result);
        var second = ((RoomView.Teacher) timed.command(code, "teacher", NEXT, first.roundId(), first.attemptId())).round();
        assertThat(second.number()).isEqualTo(2);
        assertError("STALE_ATTEMPT", () -> timed.command(code, "teacher", SKIP_ROUND, first.roundId(), first.attemptId()));
        assertError("TEACHER_ONLY", () -> timed.command(code, "fast", SKIP_ROUND, second.roundId(), second.attemptId()));
        var third = (RoomView.Teacher) timed.command(code, "teacher", SKIP_ROUND, second.roundId(), second.attemptId());
        assertThat(third.round().number()).isEqualTo(3);
        assertThat(third.room().stars()).isEqualTo(1);
        assertThat(third.room().submittedCount()).isZero();
        assertThat(third.room().timing().choicesOpenAt()).isEqualTo(clock.millis() + 3_000);

        clock.advance(Duration.ofMinutes(1));
        timed.tickRooms();
        assertThat(((RoomView.Teacher) timed.snapshot(code, "teacher")).room().state()).isEqualTo(ROUND_OPEN);
        timed.command(code, "teacher", REVEAL, third.round().roundId(), third.round().attemptId());
        var finished = (RoomView.Teacher) timed.command(code, "teacher", NEXT, third.round().roundId(), third.round().attemptId());
        assertThat(finished.room().state()).isEqualTo(FINISHED);
        assertThat(finished.room().stars()).isEqualTo(1);
        assertThat(finished.report()).isNotNull();
    }

    @Test
    void relayNeedsBothPlayersAndKeepsTheSharedBoardAcrossMissions() {
        var blueImage = UUID.randomUUID();
        var deck = GameDeck.build(GameDeck.Mode.RELAY, 2, List.of(
            new Lesson.Card("blue", "", new Lesson.Picture(Lesson.PictureKind.UPLOAD, blueImage.toString()), ""),
            new Lesson.Card("yellow", "", new Lesson.Picture(Lesson.PictureKind.EMOJI, "🟨"), ""),
            new Lesson.Card("red", "", new Lesson.Picture(Lesson.PictureKind.EMOJI, "🟥"), ""),
            new Lesson.Card("green", "", new Lesson.Picture(Lesson.PictureKind.EMOJI, "🟩"), "")), false);
        String code = ((RoomView.Teacher) rooms.create("teacher", deck, "Lights", "Mai")).room().code();
        rooms.join(code, "an", "rabbit", "An");
        assertError("RELAY_NEEDS_PLAYERS", () -> rooms.command(code, "teacher", START, null, null));
        rooms.join(code, "bao", "chick", "Bảo");

        var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var first = started.round();
        assertThat(started.relay().finder().name()).isEqualTo("An");
        assertThat(started.relay().receiver().name()).isEqualTo("Bảo");
        assertThat(started.prompt()).isEqualTo("Find “red”.");
        var an = (RoomView.Child) rooms.snapshot(code, "an");
        assertThat(an.relay().canAct()).isTrue();
        assertThat(an.relay().carried()).isNull();
        assertThat(an.answer()).isNull();
        rooms.requireRoundImage(code, "bao", blueImage);
        assertError("IMAGE_NOT_FOUND", () -> rooms.requireRoundImage(code, "guest", blueImage));

        String red = first.options().stream().filter(id -> first.choiceWords().get(id).equals("red")).findFirst().orElseThrow();
        String green = first.options().stream().filter(id -> !id.equals(red)).findFirst().orElseThrow();
        assertError("RELAY_WAIT_TURN", () -> rooms.choose(code, "bao", first.roundId(), first.attemptId(), red));
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", RELAY_HANDOFF, first.roundId(), first.attemptId()));
        assertError("RELAY_TRY_AGAIN", () -> rooms.choose(code, "an", first.roundId(), first.attemptId(), green));
        assertThat(rooms.snapshot(code, "teacher")).isEqualTo(started);
        rooms.choose(code, "an", first.roundId(), first.attemptId(), red);
        var ready = (RoomView.Child) rooms.snapshot(code, "bao");
        assertThat(ready.relay().stage()).isEqualTo(RoomView.RelayStage.READY);
        assertThat(ready.relay().carried().word()).isEqualTo("red");
        assertThat(ready.relay().canAct()).isFalse();
        assertError("RELAY_WAIT_TURN", () -> rooms.choose(code, "bao", first.roundId(), first.attemptId(), "left"));
        assertError("TEACHER_ONLY", () -> rooms.command(code, "an", RELAY_HANDOFF, first.roundId(), first.attemptId()));

        var placing = (RoomView.Teacher) rooms.command(code, "teacher", RELAY_HANDOFF, first.roundId(), first.attemptId());
        assertThat(placing.prompt()).isEqualTo("Put “red” next to “blue”.");
        assertError("RELAY_WAIT_TURN", () -> rooms.choose(code, "an", first.roundId(), first.attemptId(), "left"));
        assertError("RELAY_TRY_AGAIN", () -> rooms.choose(code, "bao", first.roundId(), first.attemptId(), "right"));
        var placed = (RoomView.Child) rooms.choose(code, "bao", first.roundId(), first.attemptId(), "left");
        assertThat(placed.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(placed.room().stars()).isEqualTo(1);
        assertThat(placed.relay().slots().getFirst().placed()).extracting(RoomView.RelayTile::word).containsExactly("red");
        assertThat(rooms.choose(code, "bao", first.roundId(), first.attemptId(), "left")).isEqualTo(placed);

        var next = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, first.roundId(), first.attemptId());
        var second = next.round();
        assertThat(next.relay().finder().name()).isEqualTo("Bảo");
        assertThat(next.relay().receiver().name()).isEqualTo("An");
        assertThat(next.relay().slots()).isEqualTo(placed.relay().slots());
        assertError("STALE_ATTEMPT", () -> rooms.choose(code, "bao", first.roundId(), first.attemptId(), "left"));

        rooms.command(code, "teacher", SKIP_ROUND, second.roundId(), second.attemptId());
        var finished = (RoomView.Child) rooms.snapshot(code, "an");
        assertThat(finished.room().state()).isEqualTo(FINISHED);
        assertThat(finished.result()).isNull();
        assertThat(finished.relay().slots()).isEqualTo(placed.relay().slots());
        rooms.requireRoundImage(code, "an", blueImage);
        assertError("ROOM_FINISHED", () -> rooms.choose(code, "bao", second.roundId(), second.attemptId(), green));
    }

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
        rooms.join(code, "first", "rabbit", "first");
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
        var late = (RoomView.Child) rooms.join(code, "late", "cow", "late");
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
        rooms.join(code, "first", "rabbit", "first");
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
        rooms.join(code, "first", "rabbit", "first");
        rooms.join(code, "second", "cow", "second");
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
        rooms.join(code, "first", "rabbit", "first");
        var round = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var firstOptions = round.round().options().stream().map(round.round().labels()::get).toList();
        assertThat(round.room().totalRounds()).isEqualTo(4);
        var incorrect = submitWordAndReveal(code, round, false);
        assertThat(incorrect.room().totalRounds()).isEqualTo(5);
        assertThat(incorrect.room().stars()).isZero();
        assertThat(((RoomView.Teacher) rooms.snapshot(code, "teacher")).roundPassed()).isFalse();
        round = (RoomView.Teacher) rooms.command(code, "teacher", RETRY, round.round().roundId(), round.round().attemptId());
        assertThat(submitWordAndReveal(code, round, false).room().totalRounds()).isEqualTo(5);

        for (String word : List.of("rainy", "cloudy")) {
            round = next(code, round);
            assertThat(round.prompt()).isEqualTo(word);
            assertThat(round.round().review()).isFalse();
            submitWordAndReveal(code, round, true);
        }
        round = next(code, round);
        assertThat(round.round().review()).isTrue();
        assertThat(round.round().number()).isEqualTo(4);
        assertThat(round.prompt()).isEqualTo("sunny");
        assertThat(round.round().options().stream().map(round.round().labels()::get).toList()).isNotEqualTo(firstOptions);
        assertThat(submitWordAndReveal(code, round, false).room().totalRounds()).isEqualTo(5);

        round = next(code, round);
        assertThat(round.prompt()).isEqualTo("windy");
        assertThat(round.round().review()).isFalse();
        var extended = submitWordAndReveal(code, round, false).room();
        assertThat(extended.totalRounds()).isEqualTo(6);
        assertThat(extended.stars()).isEqualTo(2);
        round = next(code, round);
        assertThat(round.round().review()).isTrue();
        assertThat(round.round().number()).isEqualTo(6);
        assertThat(round.prompt()).isEqualTo("windy");
        assertThat(submitWordAndReveal(code, round, true).room().stars()).isEqualTo(3);
        var finished = next(code, round);
        assertThat(finished.room().state()).isEqualTo(FINISHED);
        assertThat(finished.room().totalRounds()).isEqualTo(6);
    }

    private RoomView.Teacher submitWordAndReveal(String code, RoomView.Teacher current, boolean correct) {
        var round = current.round();
        var choice = round.options().stream()
            .filter(option -> current.prompt().equals(round.labels().get(option)) == correct).findFirst().orElseThrow();
        rooms.choose(code, "first", round.roundId(), round.attemptId(), choice);
        return reveal(code, round);
    }

    private RoomView.Teacher reveal(String code, RoomView.Round round) {
        return (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId());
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
        reveal(code, round.round());
        round = (RoomView.Teacher) rooms.command(code, "teacher", RETRY, round.round().roundId(), round.round().attemptId());
        rooms.choose(code, "first", round.round().roundId(), round.round().attemptId(), "duck");
        rooms.choose(code, "second", round.round().roundId(), round.round().attemptId(), "duck");
        reveal(code, round.round());

        clock.advance(Duration.ofSeconds(1));
        round = next(code, round);
        rooms.join(code, "late", "pig", "Linh");
        rooms.choose(code, "first", round.round().roundId(), round.round().attemptId(), "cow");
        rooms.choose(code, "second", round.round().roundId(), round.round().attemptId(), "pig");
        rooms.choose(code, "late", round.round().roundId(), round.round().attemptId(), "cow");
        reveal(code, round.round());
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
        assertThat(report.totalRounds()).isEqualTo(3);
        assertThat(report.players()).extracting(RoomView.PlayerResult::firstCorrect).containsExactly(2, 0, 1);
        assertThat(report.players()).extracting(RoomView.PlayerResult::participatedRounds).containsExactly(3, 2, 2);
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
        rooms.join(code, "first", "rabbit", "first");
        var view = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        for (int index = 0; index < 3; index++) {
            rooms.command(code, "teacher", REVEAL, view.round().roundId(), view.round().attemptId());
            view = next(code, view);
        }
        assertThat(view.report()).isNotNull();
        clock.advance(Duration.ofHours(2));
        rooms.tickRooms();
        assertThat(((RoomView.Ended) rooms.snapshot(code, "teacher")).reason()).isEqualTo("ROOM_EXPIRED");
        assertError("ROOM_EXPIRED", () -> rooms.reviewLesson(code, "teacher"));
    }

    @Test
    void runsThreeRoundsAndRewardsEachRoundOnlyWhenEnoughChildrenAnswerCorrectly() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        assertError("NO_PLAYERS", () -> rooms.command(code, "teacher", START, null, null));
        rooms.join(code, "first", "rabbit", "first");
        rooms.join(code, "second", "duck", "second");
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
        assertThat(last.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(last.answer()).isNull();
        assertThat(last.correct()).isNull();
        var revealed = reveal(code, first.round());
        assertThat(revealed.room().stars()).isZero();
        assertThat(revealed.players().getFirst().correct()).isFalse();
        var retry = (RoomView.Teacher) rooms.command(code, "teacher", RETRY, roundId, attemptId);
        assertThat(retry.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(retry.round().attemptId()).isNotEqualTo(attemptId);
        assertThat(retry.players().getFirst().selection()).isNull();
        assertError("STALE_ATTEMPT", () -> rooms.choose(code, "first", roundId, attemptId, "duck"));
        rooms.choose(code, "first", roundId, retry.round().attemptId(), "duck");
        rooms.choose(code, "second", roundId, retry.round().attemptId(), "cow");
        var secondReveal = reveal(code, retry.round());
        assertThat(secondReveal.room().stars()).isEqualTo(1);

        var view = secondReveal;
        for (int round = 2; round <= 3; round++) {
            view = (RoomView.Teacher) rooms.command(code, "teacher", NEXT,
                view.round().roundId(), view.round().attemptId());
            assertThat(view.round().number()).isEqualTo(round);
            String answer = FARM.questions().get(round - 1).answer();
            rooms.choose(code, "first", view.round().roundId(), view.round().attemptId(), answer);
            rooms.choose(code, "second", view.round().roundId(), view.round().attemptId(), answer);
            view = reveal(code, view.round());
            assertThat(view.room().stars()).isEqualTo(round);
        }
        var finished = (RoomView.Teacher) rooms.command(code, "teacher", NEXT,
            view.round().roundId(), view.round().attemptId());
        assertThat(finished.room().state()).isEqualTo(FINISHED);
        assertThat(((RoomView.Child) rooms.snapshot(code, "first")).room().stars()).isEqualTo(3);
        assertError("ROOM_FINISHED", () -> rooms.join(code, "late", "goat", "late"));
        assertThat(((RoomView.Ended) rooms.command(code, "teacher", CLOSE, null, null)).reason())
            .isEqualTo("ROOM_CLOSED");
        assertError("ROOM_CLOSED", () -> rooms.join(code, "late", "goat", "late"));
    }

    @Test
    void lateJoinAndRefreshUseTheCurrentAttemptAndExistingAvatar() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "first", "rabbit", "first");
        var round = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        var late = (RoomView.Child) rooms.join(code, "late", "goat", "late");
        assertThat(late.round()).isEqualTo(round);
        rooms.choose(code, "late", round.roundId(), round.attemptId(), "duck");
        var refresh = (RoomView.Child) rooms.join(code, "late", "pig", "late");
        assertThat(refresh.avatar()).isEqualTo("goat");
        assertThat(refresh.selection()).isEqualTo("duck");
        assertThat(refresh.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(refresh.room().playerCount()).isEqualTo(2);
        assertThat(refresh.correct()).isNull();
        assertThat(((RoomView.Teacher) rooms.snapshot(code, "teacher")).players()).hasSize(2);
        rooms.join(code, "third", "pig", "third");
        rooms.choose(code, "first", round.roundId(), round.attemptId(), "pig");
        rooms.choose(code, "third", round.roundId(), round.attemptId(), "cow");
        var revealed = reveal(code, round);
        assertThat(revealed.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(revealed.room().playerCount()).isEqualTo(3);
        assertThat(revealed.room().stars()).isZero();
    }

    @Test
    void teacherCanRevealWithSkippedPlayersOrBeforeAnyChoice() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "first", "rabbit", "first");
        rooms.join(code, "second", "cow", "second");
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
        clock.advance(Duration.ofMinutes(1));
        rooms.tickRooms();
        assertThat(rooms.snapshot(code, "teacher")).isEqualTo(early);
        assertError("INVALID_STATE", () -> rooms.choose(code, "second", retry.roundId(), retry.attemptId(), "duck"));
        var again = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, retry.roundId(), retry.attemptId());
        assertThat(again.room().revision()).isEqualTo(early.room().revision());

        var secondRetry = ((RoomView.Teacher) rooms.command(code, "teacher", RETRY, retry.roundId(), retry.attemptId())).round();
        rooms.choose(code, "first", secondRetry.roundId(), secondRetry.attemptId(), "duck");
        rooms.choose(code, "second", secondRetry.roundId(), secondRetry.attemptId(), "duck");
        var allCorrect = reveal(code, secondRetry);
        assertThat(allCorrect.room().stars()).isEqualTo(1);
        var thirdRetry = ((RoomView.Teacher) rooms.command(code, "teacher", RETRY,
            secondRetry.roundId(), secondRetry.attemptId())).round();
        var noneCorrect = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, thirdRetry.roundId(), thirdRetry.attemptId());
        assertThat(noneCorrect.room().stars()).isEqualTo(1);
    }

    @Test
    void kickingLastChildWhoHasNotChosenLeavesTheAnswerWithTheTeacher() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "first", "rabbit", "first");
        rooms.join(code, "second", "duck", "second");
        rooms.join(code, "third", "pig", "third");
        var round = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        rooms.choose(code, "first", round.roundId(), round.attemptId(), "duck");
        rooms.choose(code, "third", round.roundId(), round.attemptId(), "cow");
        assertError("TEACHER_ONLY", () -> rooms.command(code, "first", KICK, null, null, "duck"));
        assertError("PLAYER_NOT_FOUND", () -> rooms.command(code, "teacher", KICK, null, null, "horse"));
        var afterRemovingSubmitter = (RoomView.Teacher) rooms.command(code, "teacher", KICK, null, null, "pig");
        assertThat(afterRemovingSubmitter.room().submittedCount()).isEqualTo(1);
        assertThat(afterRemovingSubmitter.room().state()).isEqualTo(ROUND_OPEN);

        int eventCount = updates.size();
        var afterKick = (RoomView.Teacher) rooms.command(code, "teacher", KICK, null, null, "duck");
        assertThat(updates).hasSize(eventCount + 1);
        assertThat(afterKick.room().revision()).isEqualTo(afterRemovingSubmitter.room().revision() + 1);
        assertThat(afterKick.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(afterKick.room().stars()).isZero();
        assertThat(reveal(code, round).room().stars()).isEqualTo(1);
        var removed = (RoomView.Guest) rooms.snapshot(code, "second");
        assertThat(removed.reason()).isEqualTo("PLAYER_REMOVED");
        assertThat(removed.avatars()).contains("duck");
        assertError("CHILD_ONLY", () -> rooms.choose(code, "second", round.roundId(), round.attemptId(), "duck"));
        var rejoined = (RoomView.Child) rooms.join(code, "second", "goat", "second");
        assertThat(rejoined.avatar()).isEqualTo("goat");
        assertThat(rejoined.selection()).isNull();
    }

    @Test
    void removingTheOnlyChildKeepsTheRoundOpen() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "first", "rabbit", "first");
        rooms.command(code, "teacher", START, null, null);
        var kicked = (RoomView.Teacher) rooms.command(code, "teacher", KICK, null, null, "rabbit");
        assertThat(kicked.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(kicked.room().playerCount()).isZero();
        assertThat(kicked.room().stars()).isZero();
    }

    @Test
    void childrenCanShareAnAvatarAndTheTeacherCanAddressThemSeparately() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        assertError("PLAYER_NAME_REQUIRED", () -> rooms.join(code, "first", "rabbit", " \u00a0 "));
        var joined = (RoomView.Child) rooms.join(code, "first", "rabbit", "An");
        assertThat(joined.name()).isEqualTo("An");
        assertThat(joined.avatars()).contains("goat").doesNotContain("rabbit");
        rooms.join(code, "second", "duck", "second");
        var shared = (RoomView.Child) rooms.changeAvatar(code, "first", "duck");
        assertThat(shared.avatar()).isEqualTo("duck");
        var roster = ((RoomView.Teacher) rooms.snapshot(code, "teacher")).players();
        assertThat(roster).extracting(RoomView.Player::avatar).containsExactly("duck", "duck");
        assertThat(roster.getFirst().id()).isNotEqualTo(roster.getLast().id());
        assertError("PLAYER_NOT_FOUND", () -> rooms.rename(code, "teacher", "duck", "An"));
        var firstId = roster.getFirst().id().toString();
        rooms.rename(code, "teacher", roster.getLast().id().toString(), "Bảo");
        assertThat(((RoomView.Child) rooms.snapshot(code, "first")).name()).isEqualTo("An");
        assertThat(((RoomView.Child) rooms.snapshot(code, "second")).name()).isEqualTo("Bảo");
        assertError("CHILD_ONLY", () -> rooms.changeAvatar(code, "teacher", "horse"));
        assertError("TEACHER_ONLY", () -> rooms.rename(code, "second", firstId, "An"));
        assertError("INVALID_DISPLAY_NAME", () -> rooms.rename(code, "teacher", firstId, "a".repeat(33)));
        var named = (RoomView.Child) rooms.setOwnName(code, "first", " Minh ");
        var switched = (RoomView.Child) rooms.changeAvatar(code, "first", "goat");
        assertThat(switched.name()).isEqualTo(named.name()).isEqualTo("Minh");
        assertThat(switched.avatar()).isEqualTo("goat");
        assertThat(switched.avatars()).contains("rabbit", "duck").doesNotContain("goat");
        assertThat(switched.room().revision()).isEqualTo(named.room().revision() + 1);
        var renamed = (RoomView.Teacher) rooms.rename(code, "teacher", firstId, "  Tú Anh  ");
        assertThat(renamed.players().getFirst().name()).isEqualTo("Tú Anh");
        assertThat(renamed.room().revision()).isEqualTo(switched.room().revision() + 1);
        assertThat(((RoomView.Child) rooms.snapshot(code, "first")).name()).isEqualTo("Tú Anh");
        rooms.command(code, "teacher", START, null, null);
        assertError("INVALID_STATE", () -> rooms.changeAvatar(code, "first", "rabbit"));
        assertError("INVALID_STATE", () -> rooms.setOwnName(code, "first", "Minh"));
        assertError("PLAYER_NAME_REQUIRED", () -> rooms.rename(code, "teacher", firstId, " "));
        assertThat(((RoomView.Child) rooms.snapshot(code, "first")).name()).isEqualTo("Tú Anh");
    }

    @Test
    void twoConcurrentJoinsCanShareAnAvatarButStillRespectCapacity() throws Exception {
        // The event sink is intentionally a no-op for concurrent activity.
        var concurrentRooms = new RoomService(clock, Duration.ofHours(2),
            Duration.ZERO, event -> {});
        String code = ((RoomView.Teacher) concurrentRooms.create("teacher", FARM)).room().code();
        assertThat(race(
            () -> joinResult(concurrentRooms, code, "a", "rabbit"),
            () -> joinResult(concurrentRooms, code, "b", "rabbit")))
            .containsExactly("JOINED", "JOINED");
        concurrentRooms.join(code, "c", "duck", "c");
        concurrentRooms.join(code, "d", "cow", "d");
        concurrentRooms.join(code, "e", "pig", "e");
        assertThat(race(
            () -> joinResult(concurrentRooms, code, "g", "chick"),
            () -> joinResult(concurrentRooms, code, "h", "horse")))
            .containsExactlyInAnyOrder("JOINED", "ROOM_FULL");
        assertThat(((RoomView.Teacher) concurrentRooms.snapshot(code, "teacher")).players()).hasSize(6);
    }

    @Test
    void changingGameKeepsTheRoomAndHistoryButResetsTheCurrentGame() {
        var created = (RoomView.Teacher) rooms.create("teacher", FARM);
        String code = created.room().code();
        var gameId = created.room().gameId();
        rooms.join(code, "first", "rabbit", "An");
        rooms.join(code, "second", "rabbit", "Bảo");
        assertError("TEACHER_ONLY", () -> rooms.changeGame(code, "first", gameId, current -> current));
        var playing = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        assertError("INVALID_STATE", () -> rooms.changeGame(code, "teacher", gameId, current -> current));
        var round = playing.round();
        rooms.choose(code, "first", round.roundId(), round.attemptId(), "duck");
        rooms.choose(code, "second", round.roundId(), round.attemptId(), "cow");
        var revealed = reveal(code, round);
        var second = next(code, revealed);
        var last = next(code, reveal(code, second.round()));
        var finished = (RoomView.Teacher) rooms.command(code, "teacher", SKIP_ROUND, last.round().roundId(), last.round().attemptId());
        var guest = (RoomView.Guest) rooms.snapshot(code, "new");
        assertThat(guest.reason()).isEqualTo("ROOM_FINISHED");
        assertThat(guest.avatars()).isEmpty();
        assertThat(((RoomView.Child) rooms.snapshot(code, "first")).room().state()).isEqualTo(FINISHED);

        var speaking = GameDeck.build(GameDeck.Mode.SAY_IT, 0, FARM.cards().subList(0, 1), false);
        var lobby = (RoomView.Teacher) rooms.changeGame(code, "teacher", gameId,
            current -> new RoomService.GameSetup(speaking, "Nói theo", false, false));
        assertThat(lobby.room().code()).isEqualTo(code);
        assertThat(lobby.room().state()).isEqualTo(LOBBY);
        assertThat(lobby.room().gameId()).isNotEqualTo(gameId);
        assertThat(lobby.room().stars()).isZero();
        assertThat(lobby.room().submittedCount()).isZero();
        assertThat(lobby.players()).isEqualTo(finished.players());
        assertThat(lobby.pastGames()).singleElement().satisfies(game -> assertThat(game.report()).isEqualTo(finished.report()));
        assertThat(rooms.reviewLesson(code, "teacher", gameId).cards()).extracting(Lesson.Card::word).containsExactly("cow");
        assertError("TEACHER_ONLY", () -> rooms.reviewLesson(code, "first", gameId));
        assertThat(((RoomView.Guest) rooms.snapshot(code, "new")).avatars()).contains("rabbit");
        assertError("STALE_GAME", () -> rooms.changeGame(code, "teacher", gameId, current -> current));
        assertError("STALE_GAME", () -> rooms.command(code, "teacher", START, null, null, null, null, gameId));
        assertError("INVALID_STATE", () -> rooms.choose(code, "first", round.roundId(), round.attemptId(), "duck"));

        var newRound = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        var marked = (RoomView.Teacher) rooms.command(code, "teacher", MARK, newRound.roundId(), newRound.attemptId(),
            lobby.players().getLast().id().toString(), true);
        assertThat(marked.players()).extracting(RoomView.Player::speakingMark).containsExactly(null, true);
        var newFinished = next(code, reveal(code, newRound));
        assertThat(newFinished.report().players()).extracting(RoomView.PlayerResult::firstCorrect).containsExactly(0, 1);
    }

    @Test
    void expiresActiveRoomsAndRemovesTheirData() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "first", "rabbit", "first");
        int events = updates.size();
        clock.advance(Duration.ofHours(2));
        rooms.tickRooms();
        assertThat(updates).hasSize(events + 1);
        assertThat(((RoomView.Ended) rooms.snapshot(code, "teacher")).reason()).isEqualTo("ROOM_EXPIRED");
        assertError("ROOM_EXPIRED", () -> rooms.join(code, "late", "goat", "late"));
        clock.advance(Duration.ofHours(2));
        rooms.tickRooms();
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
        rooms.join(code, "first", "rabbit", "first");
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
            var choice = (RoomView.Child) rooms.choose(code, "first", round.roundId(), round.attemptId(), correct);
            assertThat(choice.correct()).isNull();
            assertThat(choice.answer()).isNull();
            reveal(code, round);
            var revealed = (RoomView.Child) rooms.snapshot(code, "first");
            assertThat(revealed.answerWord()).isEqualTo(teacher.prompt());
            assertThat(revealed.answer()).isEqualTo(correct);
            assertThat(revealed.correct()).isTrue();
            assertThat(revealed.room().stars()).isEqualTo(number);
            seen.add(revealed.answerWord());
            teacher = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId());
        }
        assertThat(teacher.room().state()).isEqualTo(FINISHED);
        assertThat(seen).containsExactlyInAnyOrder("apple", "banana", "orange", "star");
    }

    @Test
    void concurrentChoicesStayPrivateUntilTeacherRevealsOnce() throws Exception {
        var parallelRooms = new RoomService(clock, Duration.ofHours(2),
            Duration.ZERO, event -> {});
        String code = ((RoomView.Teacher) parallelRooms.create("teacher", FARM)).room().code();
        parallelRooms.join(code, "first", "rabbit", "first");
        parallelRooms.join(code, "second", "duck", "second");
        var round = ((RoomView.Teacher) parallelRooms.command(code, "teacher", START, null, null)).round();
        assertThat(race(
            () -> ((RoomView.Child) parallelRooms.choose(code, "first", round.roundId(), round.attemptId(), "duck")).room().state().name(),
            () -> ((RoomView.Child) parallelRooms.choose(code, "second", round.roundId(), round.attemptId(), "cow")).room().state().name()))
            .containsExactly("ROUND_OPEN", "ROUND_OPEN");
        assertThat(parallelRooms.snapshot(code, "first")).isInstanceOfSatisfying(RoomView.Child.class, view -> {
            assertThat(view.answer()).isNull();
            assertThat(view.correct()).isNull();
            assertThat(view.room().stars()).isZero();
        });
        var revealed = (RoomView.Teacher) parallelRooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId());
        assertThat(revealed.room().stars()).isEqualTo(1);
        assertThat(revealed.room().submittedCount()).isEqualTo(2);
        assertThat(parallelRooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId())).isEqualTo(revealed);
    }

    @Test
    void personalResultsUseTheLastAnswerAndOnlyExposeOwnMistakesAndImages() {
        var imageId = UUID.randomUUID();
        var image = new Lesson.Picture(Lesson.PictureKind.UPLOAD, imageId.toString());
        var deck = GameDeck.build(GameDeck.Mode.PICTURE_WORD, 2, List.of(
            new Lesson.Card("rainy", "Có mưa", image, null),
            new Lesson.Card("sunny", "Có nắng", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a2"), null)), false);
        String code = ((RoomView.Teacher) rooms.create("teacher", deck)).room().code();
        rooms.join(code, "first", "rabbit", "An");
        rooms.join(code, "second", "duck", "Bảo");
        var round = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        String correct = round.options().stream().filter(option -> round.labels().get(option).equals("rainy")).findFirst().orElseThrow();
        String wrong = round.options().stream().filter(option -> !option.equals(correct)).findFirst().orElseThrow();
        rooms.choose(code, "first", round.roundId(), round.attemptId(), wrong);
        reveal(code, round);
        var retry = ((RoomView.Teacher) rooms.command(code, "teacher", RETRY, round.roundId(), round.attemptId())).round();
        rooms.choose(code, "first", retry.roundId(), retry.attemptId(), correct);
        rooms.choose(code, "second", retry.roundId(), retry.attemptId(), wrong);
        var revealed = reveal(code, retry);
        assertThat(((RoomView.Child) rooms.snapshot(code, "second")).result()).isNull();
        var last = next(code, revealed).round();
        rooms.command(code, "teacher", SKIP_ROUND, last.roundId(), last.attemptId());

        var first = (RoomView.Child) rooms.snapshot(code, "first");
        var second = (RoomView.Child) rooms.snapshot(code, "second");
        assertThat(first.room().totalRounds()).isEqualTo(2);
        assertThat(first.result()).isEqualTo(new RoomView.ChildResult(1, List.of()));
        assertThat(second.result()).isEqualTo(new RoomView.ChildResult(0, List.of(
            new RoomView.MissedQuestion(1, null, image, "sunny", "rainy"))));
        rooms.requireRoundImage(code, "second", imageId);
        assertError("IMAGE_NOT_FOUND", () -> rooms.requireRoundImage(code, "first", imageId));
        assertError("IMAGE_NOT_FOUND", () -> rooms.requireRoundImage(code, "guest", imageId));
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
            rooms.join(code, session, avatar, session);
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
