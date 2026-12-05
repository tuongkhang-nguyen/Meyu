package com.littleenglishquest;

import static com.littleenglishquest.RoomService.Command.*;
import static com.littleenglishquest.RoomView.State.*;
import static org.assertj.core.api.Assertions.*;

import java.awt.image.BufferedImage;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;

class RoomServiceTest {
    private static final GameDeck FARM = GameDeck.prepare(GameDeck.Mode.FARM, null);
    private final TestClock clock = new TestClock();
    private final List<Object> updates = new ArrayList<>();
    private final RoomService rooms = new RoomService(clock, Duration.ofHours(2),
        Duration.ZERO, updates::add);

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void finishingEarlyKeepsPublishedResultsAndIgnoresUnpublishedChoices(boolean autoReveal) {
        var setup = new RoomService.GameSetup(FARM, "Animals", false, null, null, null, autoReveal);
        var lobby = (RoomView.Teacher) rooms.create("teacher", setup, "Mai", false, false, WebsiteSettings.Look.defaults());
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "first", "rabbit", "An");
        rooms.join(code, "second", "duck", "Bao");
        var opened = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var round = opened.round();
        for (String pupil : List.of("first", "second")) {
            rooms.choose(code, pupil, round.roundId(), round.attemptId(), farmAnswer(opened));
        }
        var published = autoReveal ? (RoomView.Teacher) rooms.snapshot(code, "teacher") : reveal(code, round);
        assertThat(published.room().state()).isEqualTo(ROUND_REVEALED);
        var next = next(code, published);
        var nextRound = next.round();
        rooms.choose(code, "first", nextRound.roundId(), nextRound.attemptId(), differentChoice(nextRound, farmAnswer(next)));
        assertError("TEACHER_ONLY", () -> rooms.command(code, "second", FINISH_EARLY, null, null, null, null, game));
        var finished = (RoomView.Teacher) rooms.command(code, "teacher", FINISH_EARLY, null, null, null, null, game);
        assertThat(finished.room().state()).isEqualTo(FINISHED);
        assertThat(finished.room().gameId()).isEqualTo(game);
        assertThat(finished.room().code()).isEqualTo(code);
        assertThat(finished.report().completedRounds()).isOne();
        assertThat(finished.report().totalRounds()).isEqualTo(FARM.questions().size());
        assertThat(finished.report().hardWords()).isEmpty();
        assertThat(finished.report().players()).allSatisfy(player -> {
            assertThat(player.firstCorrect()).isOne();
            assertThat(player.participatedRounds()).isOne();
            assertThat(player.mistakes()).isEmpty();
        });
        assertThat(finished.players()).extracting(RoomView.Player::rewards)
            .isEqualTo(published.players().stream().map(RoomView.Player::rewards).toList());
        assertThat(rooms.command(code, "teacher", FINISH_EARLY, null, null, null, null, game)).isEqualTo(finished);
        var child = (RoomView.Child) rooms.choose(code, "second", nextRound.roundId(), nextRound.attemptId(), farmAnswer(next));
        assertThat(child.room().state()).isEqualTo(FINISHED);
        assertThat(child.result().correctCount()).isOne();
        assertThat(child.result().missedQuestions()).isEmpty();
        assertThat(rooms.snapshot(code, "teacher")).isEqualTo(finished);
    }

    @Test
    void finishingEarlyAndTheLastAutoRevealAnswerSettleAtMostOnce() throws Exception {
        var setup = new RoomService.GameSetup(FARM, null, false, null, null, null, true);
        var lobby = (RoomView.Teacher) rooms.create("teacher", setup, "Mai", false, false, WebsiteSettings.Look.defaults());
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "first", "rabbit", "An");
        rooms.join(code, "last", "duck", "Bao");
        var open = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var round = open.round();
        String answer = farmAnswer(open);
        rooms.choose(code, "first", round.roundId(), round.attemptId(), answer);
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var finish = pool.submit(() -> {
                start.await();
                return (RoomView.Teacher) rooms.command(code, "teacher", FINISH_EARLY, null, null, null, null, game);
            });
            var submit = pool.submit(() -> {
                start.await();
                return rooms.choose(code, "last", round.roundId(), round.attemptId(), answer);
            });
            start.countDown();
            var result = finish.get();
            submit.get();
            int completed = result.report().completedRounds();
            assertThat(completed).isBetween(0, 1);
            assertThat(result.players()).allSatisfy(player -> {
                assertThat(player.rewards().evaluated()).isEqualTo(completed);
                assertThat(player.rewards().gameStars()).isEqualTo(2 * completed);
            });
            assertThat(rooms.snapshot(code, "teacher")).isEqualTo(result);
        }
    }

    @Test
    void teacherSpeakingPausesMysteryBuzzAndAnswerAcrossReconnect() {
        var pictures = List.of("pen", "book").stream().map(word ->
            new Lesson.Card(word, "", new Lesson.Picture(Lesson.PictureKind.EMOJI, "📚"), "")).toList();
        var deck = GameDeck.build(GameDeck.Mode.GUESS_PICTURE, 0, pictures.subList(0, 1), false)
            .withSourceCards(pictures)
            .withMysterySettings(new MysteryGame.Settings(true, 3, 20, false, MysteryGame.AnswerMode.CHOICE, 2));
        var lobby = (RoomView.Teacher) rooms.create("teacher", deck);
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "child", "rabbit", "An");
        var ready = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var round = ready.round();
        rooms.command(code, "teacher", MYSTERY_START, round.roundId(), round.attemptId(), null, null, game, null, null, 0L);
        var paused = (RoomView.Teacher) rooms.setTeacherSpeaking(code, "teacher", true, round.attemptId(), ready.room().pauseVersion());
        assertThat(((RoomView.Child) rooms.heartbeat(code, "child")).room().teacherSpeaking()).isTrue();
        assertError("TEACHER_SPEAKING", () -> rooms.buzz(code, "child", game, round.roundId(), round.attemptId(), 1L));
        var resumed = (RoomView.Teacher) rooms.setTeacherSpeaking(code, "teacher", false, round.attemptId(), paused.room().pauseVersion());
        var buzzing = (RoomView.Child) rooms.buzz(code, "child", game, round.roundId(), round.attemptId(), 1L);
        var response = buzzing.round().mystery();
        var option = response.response().options().getFirst().id();
        rooms.setTeacherSpeaking(code, "teacher", true, round.attemptId(), resumed.room().pauseVersion());
        assertError("TEACHER_SPEAKING", () -> rooms.mysteryAnswer(code, "child", game, round.roundId(), round.attemptId(), response.clock().version(), option));
        var ended = (RoomView.Teacher) rooms.command(code, "teacher", FINISH_EARLY, null, null, null, null, game);
        assertThat(ended.room().teacherSpeaking()).isFalse();
        assertThat(ended.report().completedRounds()).isZero();
    }

    @Test
    void autoRevealWaitsForBothPupilsAndGradesOnceAcrossReconnect() {
        var setup = new RoomService.GameSetup(FARM, "Animals", false, null, null, null, true);
        var lobby = (RoomView.Teacher) rooms.create("teacher", setup, "Mai", false, false, WebsiteSettings.Look.defaults());
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "first", "rabbit", "An");
        rooms.join(code, "second", "cow", "Bình");
        var opened = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var round = opened.round();
        String answer = farmAnswer(opened);
        var first = (RoomView.Child) rooms.choose(code, "first", round.roundId(), round.attemptId(), answer);
        assertThat(first.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(first.rewards().evaluated()).isZero();
        var second = (RoomView.Child) rooms.heartbeat(code, "second");
        assertThat(second.answer()).isNull();
        assertThat(second.correct()).isNull();
        assertThat(second.selection()).isNull();

        var ticket = rooms.issueRejoinCode(code, "teacher", opened.players().getFirst().id());
        var rejoined = (RoomView.Child) rooms.rejoin(code, "replacement", ticket.code());
        assertThat(rejoined.selection()).isEqualTo(answer);
        assertThat(rejoined.answer()).isNull();
        String wrong = differentChoice(round, answer);
        var result = (RoomView.Child) rooms.choose(code, "second", round.roundId(), round.attemptId(), wrong);
        assertThat(result.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(result.correct()).isFalse();
        assertThat(result.round().attemptId()).isEqualTo(round.attemptId());
        assertThat(rooms.choose(code, "second", round.roundId(), round.attemptId(), wrong)).isEqualTo(result);
        rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId(), null, null, game);
        var restored = (RoomView.Child) rooms.heartbeat(code, "replacement");
        assertThat(restored.correct()).isTrue();
        assertThat(restored.rewards().score()).isEqualTo(10);
        assertThat(restored.rewards().evaluated()).isOne();
        assertThat(((RoomView.Child) rooms.snapshot(code, "second")).rewards().evaluated()).isOne();
        rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId());
        assertError("STALE_ATTEMPT", () -> rooms.choose(code, "second", round.roundId(), round.attemptId(), wrong));
    }

    @Test
    void autoRevealMissingLettersWaitsForAllRequiredSlots() {
        var deck = GameDeck.missingLetters(List.of(new Lesson.Card("tree", "", null, "")),
            new MissingLetters.Settings(MissingLetters.Difficulty.HARD, 1, false));
        var setup = new RoomService.GameSetup(deck, "Words", false, null, null, null, true);
        var lobby = (RoomView.Teacher) rooms.create("teacher", setup, "Mai", true, false, WebsiteSettings.Look.defaults());
        String code = lobby.room().code();
        rooms.join(code, "child", "rabbit", "An");
        var round = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        RoomView.Child child = null;
        var blanks = round.letters().blanks();
        assertThat(blanks.size()).isGreaterThan(1);
        for (int step = 0; step < blanks.size(); step++) {
            int position = blanks.get(step);
            child = (RoomView.Child) rooms.choose(code, "child", round.roundId(), round.attemptId(),
                "TREE".substring(position, position + 1), position, step);
            assertThat(child.room().state()).isEqualTo(step + 1 == blanks.size() ? ROUND_REVEALED : ROUND_OPEN);
        }
        assertThat(child.round().letters().correct()).isTrue();
        assertThat(child.rewards().evaluated()).isOne();
    }

    @Test
    void autoRevealAdventureRecoversAndRewardsOnceBeforeTheTeacherAdvances() {
        var cards = List.of(new Lesson.Card("rabbit", "", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a1"), ""),
            new Lesson.Card("cow", "", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a3"), ""));
        var deck = WordRace.build(cards, cards, 4,
            new WordRace.Settings(WordRace.Mode.CUSTOM, java.util.Set.of(WordRace.Type.PICTURE_WORD), WordRace.Gameplay.ADVENTURE), List.of());
        var setup = new RoomService.GameSetup(deck, "Race", false, null, null, null, true);
        var lobby = (RoomView.Teacher) rooms.create("teacher", setup, "Mai", true, false, WebsiteSettings.Look.defaults());
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "child", "rabbit", "An");
        rooms.socketPresence(code, "child", "socket", true);
        rooms.command(code, "teacher", START, null, null);
        for (int i = 0; i < 10; i++) adventureTick();
        var view = (RoomView.Teacher) rooms.command(code, "teacher", RACE_STATION, "0", null, null, null, game);
        assertThat(view.room().race().adventure().telemetry().phase()).isEqualTo(AdventureRace.Phase.STATION_WARNING);
        for (int i = 0; i < 36 && view.round() == null; i++) {
            adventureTick();
            view = (RoomView.Teacher) rooms.snapshot(code, "teacher");
        }
        var round = view.round();
        assertThat(round).isNotNull();
        String answer = deck.questions().stream().filter(q -> q.cluePicture().equals(round.cluePicture())).findFirst().orElseThrow().answer();
        var before = view.room().race().adventure();
        var revealed = (RoomView.Child) rooms.choose(code, "child", round.roundId(), round.attemptId(), answer, null, null, game);
        assertThat(revealed.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(revealed.room().race().adventure().stationAnswered()).isEqualTo(before.stationAnswered() + 1);
        assertThat(revealed.rewards().evaluated()).isOne();
        rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId(), null, null, game);
        assertThat(rooms.choose(code, "child", round.roundId(), round.attemptId(), answer, null, null, game)).isEqualTo(revealed);
        rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId(), null, null, game);
        assertThat(((RoomView.Child) rooms.snapshot(code, "child")).rewards()).isEqualTo(revealed.rewards());
    }

    @Test
    void finishedStandardGameReturnsToTheSameLobbyWithItsConfigurationAndSessionStars() {
        var setup = new RoomService.GameSetup(FARM, "Animals", false, null, null, null, true);
        var lobby = (RoomView.Teacher) rooms.create("teacher", setup, "Mai", true, false, WebsiteSettings.Look.defaults());
        String code = lobby.room().code();
        rooms.join(code, "child", "rabbit", "An");
        var view = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        while (view.room().state() != FINISHED) {
            var round = view.round();
            rooms.choose(code, "child", round.roundId(), round.attemptId(), farmAnswer(view));
            view = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId());
        }
        var finished = (RoomView.Child) rooms.snapshot(code, "child");
        UUID run = view.room().gameId();
        var returned = (RoomView.Teacher) rooms.command(code, "teacher", STOP, null, null, null, null, run);
        assertThat(returned.room().code()).isEqualTo(code);
        assertThat(returned.room().state()).isEqualTo(LOBBY);
        assertThat(returned.lessonName()).isEqualTo("Animals");
        assertThat(returned.pastGames()).hasSize(1);
        assertThat(rooms.command(code, "teacher", STOP, null, null, null, null, run)).isEqualTo(returned);
        var child = (RoomView.Child) rooms.heartbeat(code, "child");
        assertThat(child.room().state()).isEqualTo(LOBBY);
        assertThat(child.name()).isEqualTo("An");
        assertThat(child.avatar()).isEqualTo("rabbit");
        assertThat(child.rewards().sessionStars()).isEqualTo(finished.rewards().sessionStars());
        assertThat(rooms.gameConfiguration(code, "teacher").autoReveal()).isTrue();
    }


    @Test
    void adventureRetainsFirstMistakeAndOnlySettlesRewardsOnceAcrossRetryAndReconnect() {
        var cards = List.of(new Lesson.Card("rabbit", "", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a1"), ""),
            new Lesson.Card("cow", "", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a3"), ""));
        var deck = WordRace.build(cards, cards, 4,
            new WordRace.Settings(WordRace.Mode.CUSTOM, java.util.Set.of(WordRace.Type.PICTURE_WORD), WordRace.Gameplay.ADVENTURE), List.of());
        var lobby = (RoomView.Teacher) rooms.create("teacher", deck);
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "child", "rabbit", "An");
        rooms.socketPresence(code, "child", "socket-1", true);
        rooms.command(code, "teacher", START, null, null);
        for (int i = 0; i < 10; i++) adventureTick();
        var drive = (RoomView.Child) rooms.snapshot(code, "child");
        assertThat(drive.round()).isNull();
        assertThat(drive.room().race().adventure().telemetry().phase()).isEqualTo(AdventureRace.Phase.DRIVING);
        rooms.steerAdventure(code, "child", "socket-1", UUID.randomUUID(), 0, 0);
        assertThat(((RoomView.Child) rooms.snapshot(code, "child")).room().race().adventure().telemetry().lane()).isEqualTo(1);
        rooms.steerAdventure(code, "child", "socket-1", game, 0, 2);
        rooms.socketPresence(code, "child", "socket-1", false);
        for (int i = 0; i < 6; i++) adventureTick();
        var disconnected = ((RoomView.Child) rooms.snapshot(code, "child")).room().race().adventure().telemetry();
        assertThat(disconnected.waiting()).isTrue();
        assertThat(disconnected.lane()).isEqualTo(2);
        assertThat(disconnected.fuel()).isEqualTo(drive.room().race().adventure().telemetry().fuel());
        rooms.socketPresence(code, "child", "socket-2", true);
        adventureTick();
        adventureTick();
        var first = (RoomView.Teacher) rooms.command(code, "teacher", RACE_STATION, "0", null, null, null, game);
        assertThat(first.room().race().adventure().telemetry().phase()).isEqualTo(AdventureRace.Phase.STATION_WARNING);
        adventureTick();
        var warning = assertAdventurePause(code, game, AdventureRace.Phase.STATION_WARNING);
        for (int i = 0; warning.phase() == AdventureRace.Phase.STATION_WARNING && i < 6; i++) {
            adventureTick();
            first = (RoomView.Teacher) rooms.snapshot(code, "teacher");
            warning = first.room().race().adventure().telemetry();
        }
        assertThat(warning.phase()).isEqualTo(AdventureRace.Phase.STATION_APPROACH);
        adventureTick();
        var approaching = assertAdventurePause(code, game, AdventureRace.Phase.STATION_APPROACH);
        adventureTick();
        first = (RoomView.Teacher) rooms.snapshot(code, "teacher");
        assertThat(first.room().race().adventure().telemetry().entry().approach()).isGreaterThan(approaching.entry().approach());
        for (int i = 0; first.round() == null && i < 24; i++) {
            adventureTick();
            first = (RoomView.Teacher) rooms.snapshot(code, "teacher");
        }
        var round = first.round();
        assertThat(round).isNotNull();
        String correct = deck.questions().stream().filter(q -> q.cluePicture().equals(round.cluePicture())).findFirst().orElseThrow().answer();
        String incorrect = differentChoice(round, correct);
        var submitted = (RoomView.Child) rooms.choose(code, "child", round.roundId(), round.attemptId(), incorrect, null, null, game);
        assertThat(submitted.answer()).isNull();
        assertThat(submitted.rewards().gameStars()).isZero();
        rooms.choose(code, "child", round.roundId(), round.attemptId(), correct, null, null, game);
        var replacement = (RoomView.Teacher) rooms.snapshot(code, "teacher");
        assertThat(replacement.players().getFirst().selection()).isEqualTo(correct);
        assertThat(replacement.players().getFirst().correct()).isNull();
        assertThat(replacement.room().race().smartReview()).isNull();
        rooms.choose(code, "child", round.roundId(), round.attemptId(), incorrect, null, null, game);
        var wrong = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId(), null, null, game);
        var late = (RoomView.Child) rooms.choose(code, "child", round.roundId(), round.attemptId(), correct, null, null, game);
        assertThat(late.selection()).isEqualTo(incorrect);
        assertThat(late.correct()).isFalse();
        assertThat(wrong.room().race().smartReview().pending()).isEqualTo(1);
        var parked = wrong.room().race().adventure();
        assertThat(parked.stationAnswered()).isZero();
        assertThat(parked.telemetry().fuel()).isEqualTo(first.room().race().adventure().telemetry().fuel());
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId(), null, null, game));
        var retry = ((RoomView.Teacher) rooms.command(code, "teacher", RACE_ASSIST, round.roundId(), round.attemptId(), null, null, game)).round();
        assertError("STALE_ATTEMPT", () -> rooms.choose(code, "child", round.roundId(), round.attemptId(), correct, null, null, game));
        rooms.choose(code, "child", retry.roundId(), retry.attemptId(), correct, null, null, game);
        var revealed = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, retry.roundId(), retry.attemptId(), null, null, game);
        var partial = revealed.room().race().adventure();
        assertThat(partial.stationAnswered()).isEqualTo(1);
        assertThat(partial.telemetry().fuel()).isGreaterThan(parked.telemetry().fuel()).isLessThan(100);
        assertThat(rooms.command(code, "teacher", REVEAL, retry.roundId(), retry.attemptId(), null, null, game)).isEqualTo(revealed);
        assertThat(((RoomView.Child) rooms.snapshot(code, "child")).room().race().adventure().stationAnswered()).isEqualTo(1);
        var second = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, retry.roundId(), retry.attemptId(), null, null, game);
        assertThat(second.room().race().adventure().learning()).containsExactly(AdventureRace.Outcome.ASSISTED);
        var reward = second.players().getFirst().rewards();
        assertThat(reward.gameStars()).isEqualTo(RoomRewards.POLICY.completionStars());
        assertThat(reward.score()).isZero();
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", NEXT, retry.roundId(), retry.attemptId(), null, null, game));
        var last = second.round();
        String lastCorrect = deck.questions().stream().filter(q -> q.cluePicture().equals(last.cluePicture())).findFirst().orElseThrow().answer();
        rooms.choose(code, "child", last.roundId(), last.attemptId(), differentChoice(last, lastCorrect), null, null, game);
        rooms.choose(code, "child", last.roundId(), last.attemptId(), lastCorrect, null, null, game);
        var finalReveal = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, last.roundId(), last.attemptId(), null, null, game);
        assertThat(finalReveal.room().race().adventure().stationAnswered()).isEqualTo(2);
        assertThat(finalReveal.room().race().adventure().completedStations()).isZero();
        assertThat(finalReveal.room().race().adventure().telemetry().fuel()).isEqualTo(100);
        assertThat(finalReveal.room().race().smartReview().pending()).isEqualTo(1);
        var stationResponse = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, last.roundId(), last.attemptId(), null, null, game);
        var stationDone = stationResponse.room().race().adventure();
        assertThat(stationDone.completedStations()).isEqualTo(1);
        assertThat(stationDone.telemetry().fuel()).isEqualTo(100);
        assertThat(stationDone.telemetry().condition()).isEqualTo(100);
        assertThat(stationDone.telemetry().finish() - stationDone.telemetry().distance()).isEqualTo(510);
        var endedEarly = (RoomView.Teacher) rooms.command(code, "teacher", RACE_FINISH, null, null, null, null, game);
        assertThat(endedEarly.room().state()).isEqualTo(FINISHED);
        assertThat(endedEarly.room().race().complete()).isFalse();
        assertThat(endedEarly.report().players().getFirst().firstCorrect()).isEqualTo(1);
        assertThat(endedEarly.report().players().getFirst().mistakes()).hasSize(1);
        assertThat(endedEarly.room().race().smartReview().needsPractice()).isEqualTo(1);
        assertThat(endedEarly.room().race().smartReview().reviewed()).isZero();
        assertThat(endedEarly.players().getFirst().rewards().gameStars()).isEqualTo(reward.gameStars() + RoomRewards.POLICY.correctStars());
        var learning = endedEarly.learningSummary();
        assertThat(learning.gameplay().completion()).isEqualTo(AdventureLearning.Completion.ENDED_EARLY);
        assertThat(learning.gameplay().raceProgress()).isLessThan(1);
        assertThat(learning.gameplay().completedStations()).isEqualTo(1);
        assertThat(learning.questions().originals().assistedCompletions()).isEqualTo(1);
        assertThat(learning.questions().originals().correctAssistanceUnknown()).isEqualTo(1);
        assertThat(learning.learningTargets().stream().flatMap(target -> target.originalAttempts().stream())).hasSize(3);
        assertThat(learning.gameplay().learningStarsEarned()).isEqualTo(endedEarly.players().getFirst().rewards().gameStars());
        assertThat(rooms.learningSummary(code, "teacher", game)).isSameAs(learning);
        assertError("TEACHER_ONLY", () -> rooms.learningSummary(code, "child", game));
        assertThat(rooms.screen(code, "teacher", learning.studentId()).view().victorySummary()).isSameAs(learning.gameplay());
        assertThat(rooms.screen(code, "teacher", learning.studentId()).view().result()).isNull();
        var replay = (RoomView.Teacher) rooms.command(code, "teacher", RACE_REPLAY, null, null, null, null, game);
        assertThat(replay.room().race().adventure().learning()).isEmpty();
        assertThat(replay.room().race().smartReview()).isNull();
        assertThat(replay.room().gameId()).isNotEqualTo(game);
        assertThat(replay.learningSummary()).isNull();
        assertThat(rooms.learningSummary(code, "teacher", game)).isSameAs(learning);
        UUID replayId = replay.room().gameId();
        rooms.command(code, "teacher", RACE_FINISH, null, null, null, null, replayId);
        assertError("TEACHER_ONLY", () -> rooms.command(code, "child", STOP, null, null, null, null, replayId));
        var lobbyAgain = (RoomView.Teacher) rooms.command(code, "teacher", STOP, null, null, null, null, replayId);
        assertThat(lobbyAgain.room().code()).isEqualTo(code);
        assertThat(lobbyAgain.room().state()).isEqualTo(LOBBY);
        assertThat(lobbyAgain.players().getFirst().id()).isEqualTo(endedEarly.players().getFirst().id());
        assertThat(((RoomView.Child) rooms.snapshot(code, "child")).room().state()).isEqualTo(LOBBY);
        assertThat(rooms.command(code, "teacher", STOP, null, null, null, null, replayId)).isEqualTo(lobbyAgain);
        var restarted = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null, null, null, lobbyAgain.room().gameId());
        assertThat(restarted.room().race().adventure().telemetry().phase()).isEqualTo(AdventureRace.Phase.COUNTDOWN);
        var closed = (RoomView.Ended) rooms.command(code, "teacher", CLOSE, null, null, null, null, restarted.room().gameId());
        assertThat(closed.room().race()).isNull();
        assertThat(closed.victorySummary().completion()).isEqualTo(AdventureLearning.Completion.ROOM_CLOSED);
        assertThat(closed.victorySummary().learningStarsEarned()).isZero();
        assertThat(((RoomView.Ended) rooms.snapshot(code, "guest")).victorySummary()).isNull();
        adventureTick();
        assertThat(((RoomView.Ended) rooms.snapshot(code, "child")).room().state()).isEqualTo(CLOSED);
    }

    private AdventureRace.Telemetry assertAdventurePause(String code, UUID game, AdventureRace.Phase phase) {
        var response = (RoomView.Teacher) rooms.command(code, "teacher", RACE_PAUSE, null, null, null, null, game);
        var frozen = response.room().race().adventure().telemetry();
        assertThat(frozen.phase()).isEqualTo(phase);
        assertThat(frozen.phaseMs()).isPositive();
        assertThat(frozen.paused()).isTrue();
        assertThat(frozen.speed()).isZero();
        for (int i = 0; i < 25; i++) adventureTick();
        var child = (RoomView.Child) rooms.snapshot(code, "child");
        assertThat(child.round()).isNull();
        assertThat(child.room().race().adventure().telemetry()).isEqualTo(frozen);
        rooms.socketPresence(code, "child", "socket-2", true);
        rooms.command(code, "teacher", RACE_RESUME, null, null, null, null, game);
        return frozen;
    }

    private void adventureTick() {
        clock.advance(Duration.ofMillis(250));
        rooms.tickRooms();
    }

    @Test
    void adventureDoesNotFinalizeUnrevealedSelectionsAndArchivesEarlyAndCancelledRunsSeparately() {
        var cards = List.of(new Lesson.Card("rabbit", "Thỏ", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a1"), ""),
            new Lesson.Card("cow", "Bò", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a3"), ""));
        var deck = WordRace.build(cards, cards, 3,
            new WordRace.Settings(WordRace.Mode.CUSTOM, java.util.Set.of(WordRace.Type.PICTURE_WORD), WordRace.Gameplay.ADVENTURE), List.of());
        var lobby = (RoomView.Teacher) rooms.create("teacher", deck);
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "child", "rabbit", "An");
        rooms.socketPresence(code, "child", "review-socket", true);
        rooms.command(code, "teacher", START, null, null, null, null, game);
        var station = enterAdventureStation(code, game, 0);
        var round = station.round();
        String wrong = differentChoice(round, adventurePictureAnswer(deck, round));
        var choice = (RoomView.Child) rooms.choose(code, "child", round.roundId(), round.attemptId(), wrong, null, null, game);
        assertThat(choice.answer()).isNull();
        assertThat(choice.victorySummary()).isNull();
        assertError("REPORT_NOT_FOUND", () -> rooms.learningSummary(code, "teacher", game));
        var ended = (RoomView.Teacher) rooms.command(code, "teacher", RACE_FINISH, null, null, null, null, game);
        var report = ended.learningSummary();
        assertThat(report.questions().originals().notEvaluated()).isEqualTo(2);
        assertThat(report.questions().originals().incorrect()).isZero();
        assertThat(report.questionTypes().getFirst().originalAccuracy().value()).isNull();
        assertThat(report.learningTargets()).allMatch(target -> target.originalAttempts().isEmpty());
        assertThat(report.gameplay().completedStations()).isZero();
        assertThat(report.gameplay().learningStarsEarned()).isZero();
        var pin = rooms.issueRejoinCode(code, "teacher", report.studentId());
        var rejoined = (RoomView.Child) rooms.rejoin(code, "new-child", pin.code());
        assertThat(rejoined.victorySummary()).isSameAs(report.gameplay());
        assertThat(rejoined.answer()).isNull();
        assertThat(rejoined.result()).isNull();
        assertError("TEACHER_ONLY", () -> rooms.learningSummary(code, "new-child", game));
        var replay = (RoomView.Teacher) rooms.command(code, "teacher", RACE_REPLAY, null, null, null, null, game);
        UUID secondRun = replay.room().gameId();
        rooms.command(code, "teacher", RACE_FINISH, null, null, null, null, secondRun);
        var waiting = (RoomView.Teacher) rooms.command(code, "teacher", STOP, null, null, null, null, secondRun);
        rooms.command(code, "teacher", START, null, null, null, null, waiting.room().gameId());
        rooms.command(code, "teacher", STOP, null, null, null, null, waiting.room().gameId());
        var cancelled = rooms.learningSummary(code, "teacher", waiting.room().gameId());
        assertThat(cancelled.gameplay().completion()).isEqualTo(AdventureLearning.Completion.CANCELLED);
        assertThat(cancelled.targets().evaluated()).isZero();
        assertThat(rooms.learningSummary(code, "teacher", game)).isSameAs(report);
    }

    @Test
    void adventureFinalizesTheCompletedRaceOnceAndKeepsEarlierSessionStarsSeparate() {
        var cards = List.of(new Lesson.Card("rabbit", "Thỏ", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a1"), ""),
            new Lesson.Card("cow", "Bò", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a3"), ""));
        var deck = WordRace.build(cards, cards, 3,
            new WordRace.Settings(WordRace.Mode.CUSTOM, java.util.Set.of(WordRace.Type.PICTURE_WORD), WordRace.Gameplay.ADVENTURE), List.of());
        var lobby = (RoomView.Teacher) rooms.create("teacher", deck);
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "child", "rabbit", "An");
        rooms.socketPresence(code, "child", "review-socket", true);
        rooms.command(code, "teacher", START, null, null, null, null, game);
        var first = enterAdventureStation(code, game, 0);
        var second = answerAdventureCorrectly(code, game, deck, first.round());
        answerAdventureCorrectly(code, game, deck, second.round());
        RoomView.Teacher completed = null;
        for (int i = 0; i < 100; i++) {
            if (i % 10 == 0) rooms.socketPresence(code, "child", "review-socket", true);
            adventureTick();
            completed = (RoomView.Teacher) rooms.snapshot(code, "teacher");
            if (completed.room().state() == FINISHED) break;
        }
        var report = completed.learningSummary();
        assertThat(report.gameplay().completion()).isEqualTo(AdventureLearning.Completion.COMPLETED);
        assertThat(report.gameplay().raceProgress()).isEqualTo(1);
        assertThat(report.gameplay().completedStations()).isEqualTo(report.gameplay().requiredStations());
        assertThat(rooms.learningSummary(code, "teacher", game)).isSameAs(report);
        var replay = (RoomView.Teacher) rooms.command(code, "teacher", RACE_REPLAY, null, null, null, null, game);
        var ended = (RoomView.Teacher) rooms.command(code, "teacher", RACE_FINISH, null, null, null, null, replay.room().gameId());
        assertThat(ended.learningSummary().gameplay().learningStarsEarned()).isZero();
        assertThat(ended.learningSummary().sessionStars()).isPositive().isEqualTo(report.sessionStars());
        assertThat(rooms.learningSummary(code, "teacher", game)).isSameAs(report);
    }

    @Test
    void adventureRevealAndReplacementAreOrderedByTheAuthoritativeRoom() throws Exception {
        var cards = List.of(new Lesson.Card("rabbit", "", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a1"), ""),
            new Lesson.Card("cow", "", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a3"), ""));
        var deck = WordRace.build(cards, cards, 4,
            new WordRace.Settings(WordRace.Mode.CUSTOM, java.util.Set.of(WordRace.Type.PICTURE_WORD), WordRace.Gameplay.ADVENTURE), List.of());
        var lobby = (RoomView.Teacher) rooms.create("teacher", deck);
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "child", "rabbit", "An");
        rooms.socketPresence(code, "child", "review-socket", true);
        rooms.command(code, "teacher", START, null, null);
        var round = enterAdventureStation(code, game, 0).round();
        String correct = adventurePictureAnswer(deck, round);
        String incorrect = differentChoice(round, correct);
        rooms.choose(code, "child", round.roundId(), round.attemptId(), incorrect, null, null, game);
        var ready = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var replacement = pool.submit(() -> {
                ready.await();
                return rooms.choose(code, "child", round.roundId(), round.attemptId(), correct, null, null, game);
            });
            var reveal = pool.submit(() -> {
                ready.await();
                return rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId(), null, null, game);
            });
            ready.countDown();
            var official = (RoomView.Teacher) reveal.get();
            var changed = (RoomView.Child) replacement.get();
            var locked = (RoomView.Child) rooms.snapshot(code, "child");
            assertThat(locked.selection()).isEqualTo(official.players().getFirst().selection()).isEqualTo(changed.selection());
            assertThat(locked.correct()).isEqualTo(locked.selection().equals(correct));
            assertThat(official.room().race().adventure().stationAnswered()).isEqualTo(Boolean.TRUE.equals(locked.correct()) ? 1 : 0);
            assertThat(official.room().race().smartReview().pending()).isEqualTo(Boolean.TRUE.equals(locked.correct()) ? 0 : 1);
            assertThat(rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId(), null, null, game)).isEqualTo(official);
        }
    }

    @Test
    void adventureRoadEventIsSharedOnRealtimeAndReconnectUntilStationTakesPriority() {
        var cards = List.of(new Lesson.Card("rabbit", "", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a1"), ""),
            new Lesson.Card("cow", "", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a3"), ""));
        var deck = WordRace.build(cards, cards, 4,
            new WordRace.Settings(WordRace.Mode.CUSTOM, java.util.Set.of(WordRace.Type.PICTURE_WORD), WordRace.Gameplay.ADVENTURE), List.of());
        var lobby = (RoomView.Teacher) rooms.create("teacher", deck);
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "child", "rabbit", "An");
        rooms.socketPresence(code, "child", "road-1", true);
        rooms.command(code, "teacher", START, null, null);
        var frame = lobby.room().race().adventure().telemetry();
        for (int i = 0; i < 30 && frame.roadEvent() == null; i++) {
            adventureTick();
            frame = ((RoomView.Teacher) rooms.snapshot(code, "teacher")).room().race().adventure().telemetry();
        }
        assertThat(frame.roadEvent()).isNotNull();
        // Starting the drive publishes a room snapshot. The next tick sends the same event on the frame channel.
        adventureTick();
        frame = ((RoomView.Teacher) rooms.snapshot(code, "teacher")).room().race().adventure().telemetry();
        assertThat(updates.stream().filter(RoomService.AdventureFrame.class::isInstance)
            .map(RoomService.AdventureFrame.class::cast))
            .anyMatch(update -> update.audience().containsAll(List.of("teacher", "child"))
                && update.update().gameId().equals(game) && update.update().telemetry().roadEvent() != null);
        rooms.socketPresence(code, "child", "road-1", false);
        for (int i = 0; i < 8; i++) adventureTick();
        rooms.socketPresence(code, "child", "road-2", true);
        adventureTick();
        var restored = ((RoomView.Child) rooms.snapshot(code, "child")).room().race().adventure().telemetry();
        assertThat(restored.waiting()).isFalse();
        assertThat(restored.roadEvent()).isEqualTo(frame.roadEvent());
        assertThat(restored.objects()).isEqualTo(frame.objects());
        assertThat(restored.distance()).isEqualTo(frame.distance());
        assertThat(restored.fuel()).isEqualTo(frame.fuel());
        var stopping = (RoomView.Teacher) rooms.command(code, "teacher", RACE_STATION, "0", null, null, null, game);
        assertThat(stopping.room().race().adventure().telemetry().phase()).isEqualTo(AdventureRace.Phase.STATION_WARNING);
        assertThat(stopping.room().race().adventure().telemetry().roadEvent()).isNull();
        assertThat(((RoomView.Child) rooms.snapshot(code, "child")).room().race().adventure().telemetry().roadEvent()).isNull();
    }

    @ParameterizedTest
    @EnumSource(AdventureReview.Result.class)
    void adventureReviewsOnceWithoutServiceOrRewardsAndRestoresTheAttemptOnReconnect(AdventureReview.Result result) {
        var words = List.of("rabbit", "duck", "cow");
        var cards = java.util.stream.IntStream.range(0, words.size())
            .mapToObj(index -> new Lesson.Card(words.get(index), "", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a" + (index + 1)), ""))
            .toList();
        var deck = WordRace.build(cards, cards, 4,
            new WordRace.Settings(WordRace.Mode.CUSTOM, java.util.Set.of(WordRace.Type.PICTURE_WORD), WordRace.Gameplay.ADVENTURE), List.of());
        var lobby = (RoomView.Teacher) rooms.create("teacher", deck);
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "child", "rabbit", "An");
        rooms.socketPresence(code, "child", "review-socket", true);
        rooms.command(code, "teacher", START, null, null, null, null, game);
        var first = enterAdventureStation(code, game, 0);
        var original = first.round();
        String correct = adventurePictureAnswer(deck, original);
        rooms.choose(code, "child", original.roundId(), original.attemptId(), differentChoice(original, correct), null, null, game);
        assertThat(((RoomView.Teacher) rooms.snapshot(code, "teacher")).room().race().smartReview()).isNull();
        rooms.command(code, "teacher", REVEAL, original.roundId(), original.attemptId(), null, null, game);
        var retry = ((RoomView.Teacher) rooms.command(code, "teacher", RACE_ASSIST, original.roundId(), original.attemptId(), null, null, game)).round();
        var second = answerAdventureCorrectly(code, game, deck, retry);
        assertThat(second.round().review()).isFalse();
        assertThat(answerAdventureCorrectly(code, game, deck, second.round()).round()).isNull();
        var third = enterAdventureStation(code, game, 1);
        assertThat(third.round().review()).isFalse();
        var added = answerAdventureCorrectly(code, game, deck, third.round());
        var review = added.round();
        assertThat(review.review()).isTrue();
        assertThat(added.room().race().questionId()).isNotEqualTo(first.room().race().questionId());
        assertThat(added.room().race().smartReview().active().originalId()).isEqualTo(first.room().race().questionId());
        assertThat(added.room().race().adventure().stationAnswered()).isEqualTo(1);
        var service = added.room().race().adventure();
        var reward = added.players().getFirst().rewards();
        var beforeReconnect = (RoomView.Child) rooms.snapshot(code, "child");
        rooms.socketPresence(code, "child", "review-socket", false);
        rooms.socketPresence(code, "child", "reconnected", true);
        var reconnected = (RoomView.Child) rooms.snapshot(code, "child");
        assertThat(reconnected.round()).isEqualTo(beforeReconnect.round()).isEqualTo(review);
        assertThat(reconnected.answer()).isNull();
        assertThat(reconnected.round().choiceWords()).isNull();
        assertThat(reconnected.room().race().smartReview()).isNull();
        assertError("STALE_ATTEMPT", () -> rooms.choose(code, "child", original.roundId(), original.attemptId(), correct, null, null, game));
        if (result != AdventureReview.Result.SKIPPED) {
            String choice = result == AdventureReview.Result.CORRECT ? correct : differentChoice(review, correct);
            rooms.choose(code, "child", review.roundId(), review.attemptId(), differentChoice(review, choice), null, null, game);
            rooms.choose(code, "child", review.roundId(), review.attemptId(), choice, null, null, game);
            var revealed = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, review.roundId(), review.attemptId(), null, null, game);
            assertThat(revealed.room().race().smartReview().reviewed()).isEqualTo(1);
            assertThat(revealed.room().race().smartReview().correctAfterReview()).isEqualTo(result == AdventureReview.Result.CORRECT ? 1 : 0);
            assertThat(revealed.room().race().adventure()).isEqualTo(service);
            assertThat(revealed.players().getFirst().rewards()).isEqualTo(reward);
            assertThat(rooms.command(code, "teacher", REVEAL, review.roundId(), review.attemptId(), null, null, game)).isEqualTo(revealed);
            assertThat(((RoomView.Child) rooms.snapshot(code, "child")).answer()).isEqualTo(correct);
        }
        var exit = result == AdventureReview.Result.SKIPPED ? SKIP_ROUND : NEXT;
        var done = (RoomView.Teacher) rooms.command(code, "teacher", exit, review.roundId(), review.attemptId(), null, null, game);
        assertThat(done.round()).isNull();
        assertThat(done.room().race().adventure().completedStations()).isEqualTo(2);
        assertThat(done.room().race().adventure().learning()).hasSize(3);
        assertThat(done.room().race().adventure().telemetry().fuel()).isEqualTo(service.telemetry().fuel());
        assertThat(done.room().race().adventure().telemetry().condition()).isEqualTo(service.telemetry().condition());
        assertThat(done.players().getFirst().rewards()).isEqualTo(reward);
        var finished = (RoomView.Teacher) rooms.command(code, "teacher", RACE_FINISH, null, null, null, null, game);
        assertThat(finished.room().race().smartReview().needsPractice()).isEqualTo(result == AdventureReview.Result.CORRECT ? 0 : 1);
        assertThat(finished.room().race().smartReview().practice()).allMatch(target -> target.reviewResult() == result);
        var reviewSummary = finished.learningSummary().smartReview();
        assertThat(reviewSummary.scheduled()).isEqualTo(1);
        assertThat(reviewSummary.independentSuccess()).isZero();
        assertThat(reviewSummary.evaluated()).isEqualTo(result == AdventureReview.Result.SKIPPED ? 0 : 1);
        var recorded = finished.learningSummary().learningTargets().stream().flatMap(target -> target.reviewAttempts().stream()).toList();
        assertThat(recorded).hasSize(1);
        assertThat(recorded.getFirst().attemptId()).isEqualTo(review.attemptId());
        assertThat(recorded.getFirst().originalQuestionId()).isEqualTo(first.room().race().questionId());
        if (result == AdventureReview.Result.SKIPPED) assertThat(recorded.getFirst().correctAnswer()).isNull();
        if (result == AdventureReview.Result.CORRECT) assertThat(reviewSummary.correctAssistanceUnknown()).isEqualTo(1);
    }

    private RoomView.Teacher enterAdventureStation(String code, UUID game, int index) {
        var view = (RoomView.Teacher) rooms.snapshot(code, "teacher");
        for (int i = 0; i < 40 && view.room().race().adventure().telemetry().phase() != AdventureRace.Phase.DRIVING; i++) {
            adventureTick();
            view = (RoomView.Teacher) rooms.snapshot(code, "teacher");
        }
        rooms.socketPresence(code, "child", "review-socket", true);
        view = (RoomView.Teacher) rooms.command(code, "teacher", RACE_STATION, Integer.toString(index), null, null, null, game);
        assertThat(view.room().race().adventure().telemetry().phase()).isEqualTo(AdventureRace.Phase.STATION_WARNING);
        for (int i = 0; i < 40 && view.round() == null; i++) {
            adventureTick();
            view = (RoomView.Teacher) rooms.snapshot(code, "teacher");
        }
        assertThat(view.round()).isNotNull();
        return view;
    }

    private static String adventurePictureAnswer(GameDeck deck, RoomView.Round round) {
        return deck.racePool().items().stream().filter(item -> item.type() == WordRace.Type.PICTURE_WORD)
            .map(WordRace.Item::question).filter(question -> question.cluePicture().equals(round.cluePicture()))
            .findFirst().orElseThrow().answer();
    }

    private RoomView.Teacher answerAdventureCorrectly(String code, UUID game, GameDeck deck, RoomView.Round round) {
        rooms.choose(code, "child", round.roundId(), round.attemptId(), adventurePictureAnswer(deck, round), null, null, game);
        rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId(), null, null, game);
        return (RoomView.Teacher) rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId(), null, null, game);
    }

    @Test
    void mixedWordRaceKeepsAllTypesPrivateUntilRevealAndGradesThroughOneLifecycle() {
        var words = List.of("rabbit", "duck", "cow", "pig", "sheep", "chick");
        var cards = java.util.stream.IntStream.range(0, words.size())
            .mapToObj(i -> new Lesson.Card(words.get(i), "nghĩa " + i,
                new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a" + (i + 1)), "")).toList();
        var sentence = new SentenceBuilder.Item(UUID.randomUUID(), "I see a rabbit.", "Em thấy một con thỏ.",
            "I see a ___.", "rabbit", List.of("cat", "bird"), false, "animals", true);
        var deck = WordRace.build(cards, cards, 4, WordRace.DEFAULT, List.of(sentence));
        var pool = deck.racePool();
        assertThat(pool.counts()).hasSize(6);
        assertThat(pool.order(10).stream().map(i -> pool.items().get(i).type()).distinct()).hasSize(6);
        var custom = WordRace.build(cards, cards, 4,
            new WordRace.Settings(WordRace.Mode.CUSTOM, java.util.Set.of(WordRace.Type.MISSING_LETTERS)), List.of(sentence));
        assertThat(custom.racePool().order(5).stream().map(i -> custom.racePool().items().get(i).type()))
            .containsOnly(WordRace.Type.MISSING_LETTERS);
        var lobby = (RoomView.Teacher) rooms.create("teacher", deck);
        String code = lobby.room().code();
        UUID gameId = lobby.room().gameId();
        rooms.join(code, "child", "rabbit", "An");
        rooms.command(code, "teacher", START, null, null);
        clock.advance(Duration.ofSeconds(3));
        var seen = java.util.EnumSet.noneOf(WordRace.Type.class);
        for (int index = 0; index < 10; index++) {
            var open = (RoomView.Child) rooms.snapshot(code, "child");
            var race = open.room().race();
            var item = pool.items().stream().filter(candidate -> candidate.id().equals(race.questionId())).findFirst().orElseThrow();
            var round = open.round();
            seen.add(item.type());
            assertThat(race.questionType()).isEqualTo(item.type().name());
            assertThat(open.answer()).isNull();
            assertThat(open.answerPrompt()).isNull();
            assertThat(open.answerWord()).isNull();
            assertThat(race.revealedText()).isNull();
            assertThat(round.choiceWords()).isNull();
            if (item.type() == WordRace.Type.MISSING_LETTERS) {
                assertThat(round.cluePicture()).isEqualTo(item.card().picture());
                assertThat(round.clue()).contains("_").isNotEqualToIgnoringCase(item.card().word());
            }
            if (item.type() == WordRace.Type.LISTEN_PICTURE) {
                assertThat(open.spokenPrompt()).isNull();
                assertThat(round.clue()).isNull();
                assertThat(round.labels()).isNull();
                assertThat(rooms.raceListeningWord(code, "child", gameId, round.attemptId())).isEqualTo(item.card().word());
                assertError("RACE_AUDIO_UNAVAILABLE", () -> rooms.raceListeningWord(code, "visitor", gameId, round.attemptId()));
                assertError("RACE_AUDIO_UNAVAILABLE", () -> rooms.raceListeningWord(code, "child", gameId, UUID.randomUUID()));
            }
            rooms.choose(code, "child", round.roundId(), round.attemptId(), item.question().answer(), null, null, gameId);
            rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId(), null, null, gameId);
            var published = (RoomView.Child) rooms.snapshot(code, "child");
            assertThat(published.correct()).isTrue();
            assertThat(published.room().race().revealedText()).isNotBlank();
            assertThat(published.room().race().progress()).isEqualTo((index + 1) / 10d);
            rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId(), null, null, gameId);
            var reconnected = (RoomView.Child) rooms.snapshot(code, "child");
            assertThat(reconnected.rewards()).isEqualTo(published.rewards());
            assertThat(reconnected.room().race()).isEqualTo(published.room().race());
            assertThat(reconnected.round().options()).isEqualTo(round.options());
            rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId(), null, null, gameId);
        }
        assertThat(seen).containsExactlyInAnyOrder(WordRace.Type.values());
        assertThat(((RoomView.Child) rooms.snapshot(code, "child")).room().race().complete()).isTrue();
    }

    @Test
    void wordRaceCloseReturnsTerminalSnapshotsAndCanBeRetried() {
        var cards = List.of(new Lesson.Card("rabbit", "", null, ""));
        var deck = WordRace.build(cards, cards, 4, WordRace.DEFAULT, List.of());
        for (var phase : List.of(LOBBY, ROUND_OPEN, ROUND_REVEALED, FINISHED)) {
            var lobby = (RoomView.Teacher) rooms.create("teacher", deck);
            String code = lobby.room().code();
            UUID gameId = lobby.room().gameId();
            rooms.join(code, "child", "rabbit", "An");
            if (phase != LOBBY) {
                var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
                if (phase != ROUND_OPEN) {
                    clock.advance(Duration.ofSeconds(3));
                    var round = started.round();
                    rooms.choose(code, "child", round.roundId(), round.attemptId(), deck.questions().getFirst().answer(), null, null, gameId);
                    rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId(), null, null, gameId);
                    if (phase == FINISHED)
                        rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId(), null, null, gameId);
                }
            }
            assertThat(((RoomView.Child) rooms.snapshot(code, "child")).room().state()).isEqualTo(phase);
            int before = updates.size();
            var closed = (RoomView.Ended) rooms.command(code, "teacher", CLOSE, null, null, null, null, gameId);
            assertThat(closed.reason()).isEqualTo("ROOM_CLOSED");
            assertThat(closed.room().state()).isEqualTo(CLOSED);
            assertThat(closed.room().race()).isNull();
            assertThat(rooms.snapshot(code, "child")).isEqualTo(closed);
            assertThat(rooms.heartbeat(code, "child")).isEqualTo(closed);
            assertThat(rooms.command(code, "teacher", CLOSE, null, null, null, null, gameId)).isEqualTo(closed);
            assertError("ROOM_CLOSED", () -> rooms.command(code, "child", CLOSE, null, null));
            assertThat(updates).hasSize(before + 1);
        }
    }

    @Test
    void wordRaceGradesOnRevealAndKeepsAuthoritativeProgressAcrossRoundsAndReplay() {
        var cards = List.of(new Lesson.Card("duck", "", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a2"), ""),
            new Lesson.Card("cow", "", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a3"), ""),
            new Lesson.Card("tree", "", null, ""));
        var deck = GameDeck.build(GameDeck.Mode.WORD_RACE, 4, cards, false);
        var lobby = (RoomView.Teacher) rooms.create("teacher", deck);
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "child", "rabbit", "An");
        assertError("RACE_SOLO_ONLY", () -> rooms.join(code, "second", "duck", "Binh"));
        var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        assertThat(started.room().totalRounds()).isEqualTo(2);
        assertThat(started.room().race().requestedQuestions()).isEqualTo(10);
        var first = started.round();
        assertThat(first.options()).hasSize(3);
        String right = deck.questions().stream().filter(question -> question.cluePicture().equals(first.cluePicture()))
            .findFirst().orElseThrow().answer();
        String wrong = differentChoice(first, right);
        assertError("ROUND_NOT_READY", () -> rooms.choose(code, "child", first.roundId(), first.attemptId(), right, null, null, game));
        clock.advance(Duration.ofSeconds(3));
        rooms.choose(code, "child", first.roundId(), first.attemptId(), wrong, null, null, game);
        var selected = (RoomView.Child) rooms.choose(code, "child", first.roundId(), first.attemptId(), right, null, null, game);
        assertThat(selected.selection()).isEqualTo(right);
        assertThat(selected.answer()).isNull();
        assertThat(selected.answerWord()).isNull();
        assertThat(selected.correct()).isNull();
        assertThat(selected.room().race().progress()).isZero();
        assertThat(selected.rewards().gameStars()).isZero();
        rooms.command(code, "teacher", REVEAL, first.roundId(), first.attemptId(), null, null, game);
        var published = (RoomView.Child) rooms.snapshot(code, "child");
        assertThat(published.correct()).isTrue();
        assertThat(published.room().race().progress()).isEqualTo(.5);
        assertThat(published.room().race().masteredQuestions()).containsExactly(first.roundId());
        rooms.command(code, "teacher", REVEAL, first.roundId(), first.attemptId(), null, null, game);
        assertThat(((RoomView.Child) rooms.snapshot(code, "child")).rewards()).isEqualTo(published.rewards());

        var next = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, first.roundId(), first.attemptId(), null, null, game);
        assertThat(next.room().race().progress()).isEqualTo(.5);
        var second = next.round();
        assertThat(second.attemptId()).isNotEqualTo(first.attemptId());
        assertThat(second.cluePicture()).isNotEqualTo(first.cluePicture());
        String secondRight = deck.questions().stream().filter(question -> question.cluePicture().equals(second.cluePicture()))
            .findFirst().orElseThrow().answer();
        rooms.choose(code, "child", second.roundId(), second.attemptId(), differentChoice(second, secondRight), null, null, game);
        rooms.command(code, "teacher", REVEAL, second.roundId(), second.attemptId(), null, null, game);
        var missed = (RoomView.Child) rooms.snapshot(code, "child");
        assertThat(missed.correct()).isFalse();
        assertThat(missed.room().race().progress()).isEqualTo(.5);
        assertThat(missed.room().race().reviewQuestions()).containsExactly(second.roundId());
        var finished = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, second.roundId(), second.attemptId(), null, null, game);
        assertThat(finished.room().state()).isEqualTo(FINISHED);
        assertThat(finished.room().race().complete()).isFalse();
        var replay = (RoomView.Teacher) rooms.command(code, "teacher", RACE_REPLAY, null, null, null, null, game);
        assertThat(replay.room().gameId()).isNotEqualTo(game);
        assertThat(replay.room().race().progress()).isZero();
        assertThat(replay.players().getFirst().rewards().gameStars()).isZero();
        assertThat(replay.players().getFirst().rewards().sessionStars()).isEqualTo(missed.rewards().sessionStars());
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void generatedSentencesGradeTheFinalSelectionOnlyWhenRevealed(boolean autoReveal) {
        var grammar = new Curriculum.Row(Map.of("pattern", "This is my..."), List.of());
        var vocab = List.of("mum", "dad", "sister", "pencil").stream()
            .map(word -> new Curriculum.Row(Map.of("word", word), List.of())).toList();
        var explicit = new Curriculum.Row(Map.of("prompt", "This is my ___.", "answer", "This is my mum",
            "meaning", "Đây là mẹ của con."), List.of());
        var preview = SentenceBuilder.preview(List.of(explicit), List.of(grammar), vocab, java.util.Set.of());
        assertThat(preview.fill()).extracting(SentenceBuilder.Item::word).containsExactly("mum", "dad", "sister");
        assertThat(preview.order()).extracting(SentenceBuilder.Item::sentence).containsExactly(
            "This is my mum.", "This is my dad.", "This is my sister.");
        for (var kind : SentenceBuilder.Kind.values()) {
            boolean order = kind == SentenceBuilder.Kind.ORDER;
            var items = order ? preview.order() : preview.fill();
            var question = SentenceBuilder.question(items.getFirst(), items, kind, 4);
            var setup = new RoomService.GameSetup(GameDeck.sentences(List.of(question), List.of()), null, false, null, null, null, autoReveal);
            String code = ((RoomView.Teacher) rooms.create("teacher", setup, "Mai", false, false, WebsiteSettings.Look.defaults())).room().code();
            rooms.join(code, "an", "rabbit", "An");
            var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
            var round = started.round();
            var game = started.room().gameId();
            assertThat(round.options()).hasSize(order ? 4 : 3);
            if (order) {
                assertThat(String.join(".", round.options())).isNotEqualTo(question.answer());
                assertError("INVALID_CHOICE", () -> rooms.choose(code, "an", round.roundId(), round.attemptId(), question.options().getFirst(), null, null, game));
            }
            String wrong = order ? String.join(".", round.options()) : differentChoice(round, question.answer());
            if (!autoReveal) rooms.choose(code, "an", round.roundId(), round.attemptId(), wrong, null, null, game);
            var before = (RoomView.Child) rooms.snapshot(code, "an");
            assertThat(before.round().clue()).doesNotContain("This is my mum.");
            var submitted = (RoomView.Child) rooms.choose(code, "an", round.roundId(), round.attemptId(), question.answer(), null, null, game);
            if (!autoReveal) {
                assertThat(submitted.answer()).isNull();
                assertThat(submitted.answerWord()).isNull();
                assertThat(submitted.answerPrompt()).isNull();
                assertThat(submitted.correct()).isNull();
                assertThat(submitted.rewards().gameStars()).isZero();
                assertThat(submitted.round().options()).isEqualTo(round.options());
                reveal(code, round);
            } else {
                assertThat(submitted.room().state()).isEqualTo(ROUND_REVEALED);
            }
            var after = (RoomView.Child) rooms.snapshot(code, "an");
            assertThat(after.answerPrompt()).isEqualTo("This is my mum.");
            assertThat(after.correct()).isTrue();
            assertThat(after.rewards().gameStars()).isEqualTo(2);
            reveal(code, round);
            assertThat(((RoomView.Child) rooms.snapshot(code, "an")).rewards().gameStars()).isEqualTo(2);
        }
    }

    @Test
    void rewardsRevealImmediatelyAndLetsRetryReplaceTheGradeWithoutDuplicatingIt() {
        String code = ((RoomView.Teacher) rooms.create("teacher", FARM)).room().code();
        rooms.join(code, "an", "rabbit", "An");
        rooms.join(code, "bao", "duck", "An");
        var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        UUID pupil = started.players().getFirst().id();
        UUID request = UUID.randomUUID();
        assertError("TEACHER_ONLY", () -> rooms.reward(code, "bao", pupil, request));
        var firstAward = (RoomView.Teacher) rooms.reward(code, "teacher", pupil, request);
        assertThat(rooms.reward(code, "teacher", pupil, request)).isEqualTo(firstAward);
        assertThat(firstAward.players()).extracting(player -> player.rewards().sessionStars()).containsExactly(1, 0);

        var round = started.round();
        String answer = FARM.questions().stream().filter(question -> question.prompt().equals(started.prompt())).findFirst().orElseThrow().answer();
        String wrong = round.options().stream().filter(option -> !option.equals(answer)).findFirst().orElseThrow();
        var picked = (RoomView.Child) rooms.choose(code, "an", round.roundId(), round.attemptId(), wrong);
        assertThat(picked.answer()).isNull();
        assertThat(picked.rewards().sessionStars()).isEqualTo(1);
        var wrongReveal = reveal(code, round);
        assertThat(wrongReveal.players().getFirst().rewards().sessionStars()).isEqualTo(2);
        var retry = ((RoomView.Teacher) rooms.command(code, "teacher", RETRY, round.roundId(), round.attemptId())).round();
        rooms.choose(code, "an", retry.roundId(), retry.attemptId(), answer);
        assertThat(((RoomView.Child) rooms.snapshot(code, "an")).rewards().sessionStars()).isEqualTo(1);
        var published = reveal(code, retry);
        assertThat(published.players().getFirst().rewards()).isEqualTo(new RoomRewards.View(10, 2, 3, 1, 1, 1, 1, 1));
        assertThat(reveal(code, retry)).isEqualTo(published);
        var next = next(code, published);
        assertThat(next.players().getFirst().rewards()).isEqualTo(new RoomRewards.View(10, 2, 3, 1, 1, 1, 1, 1));
        assertThat(next.players().getLast().rewards().sessionStars()).isZero();
    }

    @Test
    void introKeepsLessonOrderAndEveryGameQuestionAppearsOnceAfterIt() {
        var code = ((RoomView.Teacher) rooms.create("teacher", FARM, "Farm", "Mai", true)).room().code();
        rooms.join(code, "an", "rabbit", "An");
        var intro = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        for (var card : FARM.introCards()) {
            assertThat(intro.intro().word()).isEqualTo(card.word());
            intro = (RoomView.Teacher) rooms.command(code, "teacher", INTRO_NEXT, null, intro.intro().stepId());
        }
        var prompts = new ArrayList<String>();
        var turn = intro;
        for (int i = 0; i < FARM.questions().size(); i++) {
            prompts.add(turn.prompt());
            var child = (RoomView.Child) rooms.snapshot(code, "an");
            assertThat(child.spokenPrompt()).isEqualTo(turn.prompt());
            assertThat(child.round().options()).isEqualTo(turn.round().options());
            turn = next(code, reveal(code, turn.round()));
        }
        var original = FARM.questions().stream().map(GameDeck.Question::prompt).toList();
        assertThat(prompts).containsExactlyInAnyOrderElementsOf(original).isNotEqualTo(original);
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void standardPlayableModesRewardCorrectAndIncorrectOnReveal(boolean autoReveal) {
        for (var mode : List.of(GameDeck.Mode.LISTEN_PICTURE, GameDeck.Mode.PICTURE_WORD, GameDeck.Mode.MEANING_WORD,
                GameDeck.Mode.SENTENCE_FRAME, GameDeck.Mode.TRUE_FALSE)) {
            var deck = GameDeck.build(mode, 3, FARM.cards(), false);
            var setup = new RoomService.GameSetup(deck, null, false, null, null, null, autoReveal);
            String code = ((RoomView.Teacher) rooms.create("teacher", setup, "Mai", false, false, WebsiteSettings.Look.defaults())).room().code();
            rooms.join(code, "right", "rabbit", "An");
            rooms.join(code, "wrong", "duck", "Bảo");
            var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
            var round = started.round();
            String answer = deck.questions().stream().filter(question -> question.prompt().equals(started.prompt())
                && java.util.Objects.equals(question.cluePicture(), round.cluePicture())).findFirst().orElseThrow().answer();
            String other = round.options().stream().filter(option -> !option.equals(answer)).findFirst().orElseThrow();
            rooms.choose(code, "right", round.roundId(), round.attemptId(), answer);
            var last = (RoomView.Child) rooms.choose(code, "wrong", round.roundId(), round.attemptId(), other);
            assertThat(last.room().state()).isEqualTo(autoReveal ? ROUND_REVEALED : ROUND_OPEN);
            var published = reveal(code, round);
            assertThat(published.players()).extracting(player -> player.rewards().gameStars()).containsExactly(2, 1);
            var next = next(code, published);
            assertThat(next.players()).extracting(player -> player.rewards().gameStars()).containsExactly(2, 1);
            assertThat(next.players()).extracting(player -> player.rewards().score()).containsExactly(10, 0);
        }
    }

    @Test
    void wheelSerializesConcurrentSpinsAndKeepsTheResultAcrossSessionsAndReplay() throws Exception {
        var cards = List.of("book", "apple").stream().map(word ->
            new Lesson.Card(word, "nghĩa " + word, new Lesson.Picture(Lesson.PictureKind.UPLOAD, UUID.randomUUID().toString()), "")).toList();
        var options = new LuckyWheel.Settings(LuckyWheel.Mode.PICTURE_CHALLENGE, LuckyWheel.Permission.BOTH, 4, true, false, null, "");
        var deck = GameDeck.build(GameDeck.Mode.LUCKY_WHEEL, 2, cards, false).withWheelSettings(options);
        var lobby = (RoomView.Teacher) rooms.create("teacher", deck, "Wheel", "Mai");
        String code = lobby.room().code();
        UUID gameId = lobby.room().gameId();
        rooms.join(code, "an", "rabbit", "An");
        rooms.join(code, "bao", "duck", "Bảo");
        var ready = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var first = ready.round();
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", FINISH_EARLY, null, null, null, null, gameId));
        assertThat(first.wheel().pupil()).isNull();
        assertError("WHEEL_PICK_PUPIL", () -> rooms.wheel(code, "teacher", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.SPIN, null, null, null));
        var assigned = (RoomView.Teacher) rooms.wheel(code, "teacher", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.ASSIGN,
            ready.players().getFirst().id(), null, first.wheel().controlId());
        UUID assignedControl = assigned.round().wheel().controlId();
        assertError("WHEEL_SPIN_DENIED", () -> rooms.wheel(code, "bao", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.SPIN, null, null, null));
        for (int i = 0; i < 2; i++) assertError("WHEEL_SPIN_DENIED", () -> rooms.wheel(code, "an", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.SPIN, null, null, assignedControl));
        assertError("TEACHER_ONLY", () -> rooms.wheel(code, "an", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.UNLOCK_SPIN, null, null, assignedControl));
        assertError("STALE_ATTEMPT", () -> rooms.wheel(code, "teacher", gameId, first.roundId(), first.attemptId(),
            LuckyWheel.Action.UNLOCK_SPIN, ready.players().getLast().id(), null, assignedControl));
        var unlocked = (RoomView.Teacher) rooms.wheel(code, "teacher", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.UNLOCK_SPIN,
            ready.players().getFirst().id(), null, assignedControl);
        assertThat(((RoomView.Child) rooms.snapshot(code, "an")).round().wheel().canSpin()).isTrue();
        UUID oldControl = unlocked.round().wheel().controlId();
        var locked = (RoomView.Teacher) rooms.wheel(code, "teacher", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.LOCK_SPIN,
            ready.players().getFirst().id(), null, oldControl);
        assertThat(((RoomView.Child) rooms.snapshot(code, "an")).round().wheel().canSpin()).isFalse();
        var active = (RoomView.Teacher) rooms.wheel(code, "teacher", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.UNLOCK_SPIN,
            ready.players().getFirst().id(), null, locked.round().wheel().controlId());
        UUID spinControl = active.round().wheel().controlId();
        assertError("STALE_ATTEMPT", () -> rooms.wheel(code, "an", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.SPIN, null, null, oldControl));
        try (var pool = Executors.newFixedThreadPool(2)) {
            var start = new CountDownLatch(1);
            List<Callable<String>> tasks = List.of(() -> {
                start.await();
                try { rooms.wheel(code, "teacher", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.SPIN, null, null, spinControl); }
                catch (RoomError error) { return error.code; }
                return "ACCEPTED";
            }, () -> {
                start.await();
                try { rooms.wheel(code, "an", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.SPIN, null, null, spinControl); }
                catch (RoomError error) { return error.code; }
                return "ACCEPTED";
            });
            var calls = tasks.stream().map(pool::submit).toList();
            start.countDown();
            assertThat(List.of(calls.getFirst().get(), calls.getLast().get())).containsExactlyInAnyOrder("ACCEPTED", "INVALID_STATE");
        }
        var same = ((RoomView.Child) rooms.snapshot(code, "an")).round().wheel();
        assertThat(same.pupilSpinUnlocked()).isFalse();
        assertThat(same.answer()).isNull();
        assertThat(same.segments()).allMatch(segment -> segment.word() == null);
        assertThat(rooms.screen(code, "teacher", ready.players().getFirst().id()).view().round().wheel().spin()).isEqualTo(same.spin());
        assertError("INVALID_STATE", () -> rooms.wheel(code, "teacher", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.ASSIGN, ready.players().getLast().id(), null, null));
        assertError("INVALID_STATE", () -> rooms.wheel(code, "teacher", gameId, first.roundId(), first.attemptId(),
            LuckyWheel.Action.ASSESS, null, LuckyWheel.Mark.CORRECT, null));
        clock.advance(Duration.ofMillis(3600));
        assertThat(((RoomView.Child) rooms.snapshot(code, "an")).round().wheel().spin()).isEqualTo(same.spin());
        rooms.wheel(code, "teacher", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.ASSESS, null, LuckyWheel.Mark.CORRECT, null);
        var next = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, first.roundId(), first.attemptId(), null, null, gameId);
        assertThat(next.round().wheel().pupilSpinUnlocked()).isFalse();
        assertThat(next.round().wheel().pupil()).isNull();
        assertThat(next.round().wheel().progress().pupilTurns()).containsEntry(ready.players().getFirst().id(), 1);
        assertError("STALE_ATTEMPT", () -> rooms.wheel(code, "an", gameId, first.roundId(), first.attemptId(), LuckyWheel.Action.SPIN, null, null, spinControl));
        var nextPupil = (RoomView.Teacher) rooms.wheel(code, "teacher", gameId, next.round().roundId(), next.round().attemptId(), LuckyWheel.Action.ASSIGN,
            ready.players().getFirst().id(), null, next.round().wheel().controlId());
        rooms.wheel(code, "teacher", gameId, next.round().roundId(), next.round().attemptId(), LuckyWheel.Action.ASSESS, null,
            LuckyWheel.Mark.SKIPPED, nextPupil.round().wheel().controlId());
        var finished = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, next.round().roundId(), next.round().attemptId(), null, null, gameId);
        assertThat(finished.report().wheel().counts()).isEqualTo(new LuckyWheel.Counts(1, 0, 0, 1));
        assertThat(finished.players()).extracting(player -> player.rewards().gameStars()).containsExactly(2, 0);
        var replay = (RoomView.Teacher) rooms.command(code, "teacher", WHEEL_REPLAY, null, null, null, null, gameId);
        assertThat(replay.room().gameId()).isNotEqualTo(gameId);
        assertThat(replay.round().wheel().wheelId()).isNotEqualTo(same.wheelId());
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void findObjectsLocksWrongChoicesAndAdvancesAfterEveryPupilIsGraded(boolean explicitRevealOption) {
        var firstImage = UUID.randomUUID().toString();
        var secondImage = UUID.randomUUID().toString();
        var cards = List.of(
            new Lesson.Card("book", "", new Lesson.Picture(Lesson.PictureKind.UPLOAD, firstImage), ""),
            new Lesson.Card("pen", "", new Lesson.Picture(Lesson.PictureKind.UPLOAD, secondImage), ""));
        var analysis = MysteryImage.inspect(new BufferedImage(40, 40, BufferedImage.TYPE_INT_RGB));
        for (var revealMode : FindObjects.RevealMode.values()) {
            boolean controlled = revealMode == FindObjects.RevealMode.TEACHER_CONTROLLED;
            var deck = GameDeck.build(GameDeck.Mode.FIND_OBJECTS, 2, cards, false)
                .withMysteryImages(Map.of(firstImage, analysis, secondImage, analysis))
                .withFindSettings(new FindObjects.Settings(4, FindObjects.Mode.LISTENING, true, revealMode,
                    FindObjects.Environment.CLASSROOM, 3, false, null));
            var setup = new RoomService.GameSetup(deck, "School things", false, null, null, null,
                explicitRevealOption ? Boolean.valueOf(!controlled) : null);
            var lobby = (RoomView.Teacher) rooms.create("teacher", setup, "Mai", false, false, WebsiteSettings.Look.defaults());
            var code = lobby.room().code();
            var run = lobby.room().gameId();
            rooms.join(code, "an", "rabbit", "An");
            rooms.join(code, "bao", "duck", "Bảo");
            var ready = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
            var question = ready.round();
            assertThat(question.findObjects().scene().template().id()).isEqualTo("classroom");
            var active = (RoomView.Teacher) rooms.command(code, "teacher", FIND_START, question.roundId(),
                question.attemptId(), null, null, run);
            var target = active.round().findObjects().target();
            var wrong = active.round().findObjects().scene().objects().stream().filter(item -> !item.id().equals(target)).findFirst().orElseThrow().id();
            var choice = (RoomView.Child) rooms.choose(code, "an", question.roundId(), question.attemptId(), wrong, null, 0, run);
            assertThat(choice.round().findObjects().target()).isEqualTo(controlled ? null : target);
            assertThat(((RoomView.Child) rooms.snapshot(code, "bao")).round().findObjects().target()).isNull();
            assertThat(choice.round().findObjects().self().correct()).isEqualTo(controlled ? null : false);
            assertThat(choice.rewards().sessionStars()).isEqualTo(controlled ? 0 : 1);
            var repeated = (RoomView.Child) rooms.choose(code, "an", question.roundId(), question.attemptId(), wrong, null, 0, run);
            assertThat(repeated.room().revision()).isEqualTo(choice.room().revision());
            assertError("FIND_ALREADY_ANSWERED", () -> rooms.choose(code, "an", question.roundId(), question.attemptId(), target, null, 1, run));
            assertError("INVALID_STATE", () -> rooms.command(code, "teacher", NEXT, question.roundId(), question.attemptId(), null, null, run));
            var last = (RoomView.Child) rooms.choose(code, "bao", question.roundId(), question.attemptId(), wrong, null, 0, run);
            assertThat(last.room().state()).isEqualTo(explicitRevealOption && !controlled ? ROUND_REVEALED : ROUND_OPEN);
            if (controlled) {
                var pending = Map.of(active.players().get(0).id(), 1, active.players().get(1).id(), 1);
                var published = (RoomView.Teacher) rooms.command(code, "teacher", FIND_PUBLISH, question.roundId(), question.attemptId(),
                    null, null, run, null, null, null, pending, false);
                var own = (RoomView.Child) rooms.snapshot(code, "an");
                assertThat(own.round().findObjects().target()).isEqualTo(target);
                var replay = (RoomView.Teacher) rooms.command(code, "teacher", FIND_PUBLISH, question.roundId(), question.attemptId(),
                    null, null, run, null, null, null, pending, false);
                assertThat(replay.room().revision()).isEqualTo(published.room().revision());
            }
            assertError("FIND_ALREADY_ANSWERED", () -> rooms.choose(code, "an", question.roundId(), question.attemptId(), target, null, 0, run));
            var next = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, question.roundId(), question.attemptId(), null, null, run);
            assertThat(next.round().number()).isEqualTo(2);
            assertThat(next.room().stars()).isZero();
            assertThat(next.players()).extracting(player -> player.rewards().gameStars()).containsExactly(1, 1);
            rooms.command(code, "teacher", SKIP_ROUND, next.round().roundId(), next.round().attemptId(), null, null, run);
            var result = (RoomView.Child) rooms.snapshot(code, "an");
            assertThat(result.result().findSummary()).isEqualTo(new RoomView.FindSummary(0, 1, 0, 1, 1));
            var replay = (RoomView.Teacher) rooms.command(code, "teacher", FIND_REPLAY, null, null, null, null, run);
            assertThat(replay.room().gameId()).isNotEqualTo(run);
            assertThat(replay.round().findObjects().scene().id()).isNotEqualTo(question.findObjects().scene().id());
            assertThat(replay.round().findObjects().scene().template().id()).isEqualTo("classroom");
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void mysteryAnswersKeepDistinctUnpicturedOptionsAndAcceptOnlyTheCurrentSpeaker(boolean autoReveal) {
        var target = new Lesson.Card("pen", "", new Lesson.Picture(Lesson.PictureKind.EMOJI, "🖊️"), "");
        var words = new ArrayList<>(List.of(target));
        for (String word : List.of("  PEN ", "red   pencil", "Red Pencil", "ruler", "book")) {
            words.add(new Lesson.Card(word, "", null, ""));
        }
        var base = GameDeck.build(GameDeck.Mode.GUESS_PICTURE, 0, List.of(target), false).withSourceCards(words);
        assertThat(MysteryGame.Settings.resolve(null).answerMode()).isEqualTo(MysteryGame.AnswerMode.SPOKEN);
        var insufficient = base.withSourceCards(words.subList(0, 4));
        assertError("MYSTERY_NEEDS_OPTIONS", () -> insufficient.withMysterySettings(
            new MysteryGame.Settings(true, 3, 20, false, MysteryGame.AnswerMode.CHOICE, 3)));
        for (var mode : List.of(MysteryGame.AnswerMode.CHOICE, MysteryGame.AnswerMode.HYBRID)) {
            for (int count : new int[] {2, 3, 4}) {
                var deck = base.withMysterySettings(new MysteryGame.Settings(true, 3, 20, false, mode, count));
                var setup = new RoomService.GameSetup(deck, "Mystery", false, null, null, null, autoReveal);
                var game = ((RoomView.Teacher) rooms.create("teacher", setup, "Mai", false, false, WebsiteSettings.Look.defaults())).room();
                String code = game.code();
                rooms.join(code, "child", "rabbit", "An");
                rooms.join(code, "other", "duck", "Binh");
                var ready = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
                var command = (java.util.function.BiFunction<RoomService.Command, Long, RoomView.Teacher>) (kind, version) ->
                    (RoomView.Teacher) rooms.command(code, "teacher", kind, ready.roundId(), ready.attemptId(),
                        null, null, game.gameId(), null, null, version);
                command.apply(MYSTERY_START, 0L);
                var buzzed = ((RoomView.Child) rooms.buzz(code, "child", game.gameId(), ready.roundId(), ready.attemptId(), 1L)).round().mystery();
                if (mode == MysteryGame.AnswerMode.HYBRID) {
                    assertThat(buzzed.response().options()).isNull();
                    command.apply(MYSTERY_HINT, 2L);
                }
                var prompt = ((RoomView.Child) rooms.snapshot(code, "child")).round().mystery();
                long version = prompt.clock().version();
                var options = prompt.response().options();
                assertThat(options).hasSize(count);
                assertThat(options.stream().map(item -> LessonDecks.key(item.word()))).doesNotHaveDuplicates();
                assertThat(prompt.word()).isNull();
                var right = options.stream().filter(item -> item.word().equals("pen")).findFirst().orElseThrow();
                var wrong = options.stream().filter(item -> !item.equals(right)).findFirst().orElseThrow();
                var other = (RoomView.Child) rooms.mysteryAnswer(code, "other", game.gameId(), ready.roundId(), ready.attemptId(), version, right.id());
                assertThat(other.round().mystery().response().options()).isNull();
                var feedback = (RoomView.Child) rooms.mysteryAnswer(code, "child", game.gameId(), ready.roundId(), ready.attemptId(), version, wrong.id());
                if (!autoReveal) {
                    assertThat(feedback.round().mystery().response().pending()).isTrue();
                    assertThat(feedback.round().mystery().response().selectionCorrect()).isNull();
                    assertThat(feedback.rewards().sessionStars()).isZero();
                    assertThat(rooms.mysteryAnswer(code, "child", game.gameId(), ready.roundId(), ready.attemptId(), version, right.id())).isEqualTo(feedback);
                    command.apply(REVEAL, version);
                    feedback = (RoomView.Child) rooms.snapshot(code, "child");
                }
                assertThat(feedback.round().mystery().clock().phase()).isEqualTo(MysteryGame.Phase.FEEDBACK);
                assertThat(feedback.round().mystery().response().selectionCorrect()).isFalse();
                assertThat(feedback.rewards().sessionStars()).isEqualTo(1);
                var duplicate = (RoomView.Child) rooms.mysteryAnswer(code, "child", game.gameId(), ready.roundId(), ready.attemptId(), version, right.id());
                assertThat(duplicate.room().revision()).isEqualTo(feedback.room().revision());
                clock.advance(Duration.ofMillis(750));
                var resumed = ((RoomView.Child) rooms.snapshot(code, "child")).round().mystery();
                assertThat(resumed.clock().elapsedMs()).isEqualTo(feedback.round().mystery().clock().elapsedMs());
                assertThat(resumed.response().options()).isNull();
                var again = ((RoomView.Child) rooms.buzz(code, "child", game.gameId(), ready.roundId(), ready.attemptId(), resumed.clock().version())).round().mystery();
                if (mode == MysteryGame.AnswerMode.HYBRID) {
                    assertThat(again.response().options()).isNull();
                    command.apply(MYSTERY_HINT, again.clock().version());
                    again = ((RoomView.Child) rooms.snapshot(code, "child")).round().mystery();
                }
                assertThat(again.response().options()).isEqualTo(options);
                var correct = (RoomView.Child) rooms.mysteryAnswer(code, "child", game.gameId(), ready.roundId(), ready.attemptId(), again.clock().version(), right.id());
                if (!autoReveal) {
                    assertThat(correct.room().state()).isEqualTo(ROUND_OPEN);
                    command.apply(REVEAL, again.clock().version());
                    correct = (RoomView.Child) rooms.snapshot(code, "child");
                }
                assertThat(correct.room().state()).isEqualTo(ROUND_REVEALED);
                assertThat(correct.rewards().gameStars()).isEqualTo(2);
                assertThat(((RoomView.Child) rooms.snapshot(code, "other")).rewards().gameStars()).isZero();
                assertThat(correct.round().mystery().response().method()).isEqualTo(mode == MysteryGame.AnswerMode.HYBRID
                    ? MysteryGame.Method.HINT : MysteryGame.Method.CHOICE);
            }
        }
    }

    @Test
    void stopKeepsCompletedHistoryAndFencesOffTheAbortedRun() {
        var card = new Lesson.Card("umbrella", "", new Lesson.Picture(Lesson.PictureKind.EMOJI, "☂️"), "");
        var deck = GameDeck.build(GameDeck.Mode.GUESS_PICTURE, 0, List.of(card), false)
            .withMysterySettings(new MysteryGame.Settings(false, 6, 30));
        var lobby = (RoomView.Teacher) rooms.create("teacher", deck, "Mystery", "Mai", false, false);
        var code = lobby.room().code();
        rooms.join(code, "child", "rabbit", "An");
        var first = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        rooms.command(code, "teacher", MYSTERY_START, first.roundId(), first.attemptId(), null, null, lobby.room().gameId(), null, null, 0L);
        rooms.command(code, "teacher", REVEAL, first.roundId(), first.attemptId());
        rooms.command(code, "teacher", NEXT, first.roundId(), first.attemptId());
        var replay = (RoomView.Teacher) rooms.command(code, "teacher", MYSTERY_REPLAY, null, null, null, null, lobby.room().gameId());
        var run = replay.room().gameId();
        assertError("TEACHER_ONLY", () -> rooms.command(code, "child", STOP, null, null, null, null, run));
        var stopped = (RoomView.Teacher) rooms.command(code, "teacher", STOP, null, null, null, null, run);
        assertThat(stopped.room().state()).isEqualTo(LOBBY);
        assertThat(stopped.room().gameId()).isNotEqualTo(run);
        assertThat(stopped.players()).extracting(RoomView.Player::id).isEqualTo(replay.players().stream().map(RoomView.Player::id).toList());
        assertThat(stopped.pastGames()).extracting(RoomView.FinishedGame::gameId).containsExactly(lobby.room().gameId());
        assertThat(stopped.report()).isNull();
        assertThat(rooms.command(code, "teacher", STOP, null, null, null, null, run)).isEqualTo(stopped);
        var again = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null, null, null, stopped.room().gameId());
        assertThat(again.round().mystery().gridSize()).isEqualTo(6);
        assertThat(again.round().mystery().opened()).isEmpty();
        assertError("STALE_GAME", () -> rooms.command(code, "teacher", STOP, null, null, null, null, run));
        assertError("STALE_ATTEMPT", () -> rooms.command(code, "teacher", REVEAL, replay.round().roundId(),
            replay.round().attemptId(), null, null, again.room().gameId()));
    }

    @Test
    void mysteryBuzzerFreezesOnTileBoundaryAndResumesWithoutClearingTheBoard() {
        var card = new Lesson.Card("umbrella", "Cái ô", new Lesson.Picture(Lesson.PictureKind.EMOJI, "☂️"), "");
        var deck = GameDeck.build(GameDeck.Mode.GUESS_PICTURE, 0, List.of(card, card), false)
            .withMysterySettings(new MysteryGame.Settings(true, 10, 20));
        var created = (RoomView.Teacher) rooms.create("teacher", deck, "Mystery", "Mai", false, false);
        String code = created.room().code();
        rooms.join(code, "child", "rabbit", "An");
        rooms.join(code, "friend", "duck", "Binh");
        var first = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        var game = created.room().gameId();
        var order = first.mystery().clock().order();
        var command = (java.util.function.BiFunction<RoomService.Command, Long, RoomView.Teacher>) (kind, version) ->
            (RoomView.Teacher) rooms.command(code, "teacher", kind, first.roundId(), first.attemptId(),
                null, null, game, null, null, version);
        assertThat(first.mystery().clock().phase()).isEqualTo(MysteryGame.Phase.READY);
        clock.advance(Duration.ofSeconds(30));
        var waiting = (RoomView.Child) rooms.buzz(code, "child", game, first.roundId(), first.attemptId(), 0L);
        assertThat(waiting.round().mystery().clock().elapsedMs()).isZero();
        assertThat(waiting.round().mystery().opened()).isEmpty();
        var started = command.apply(MYSTERY_START, 0L);
        assertThat(command.apply(MYSTERY_START, 0L).room().revision()).isEqualTo(started.room().revision());
        assertThat(first.mystery().opened()).isEmpty();
        assertThat(order).hasSize(100).doesNotHaveDuplicates();
        clock.advance(Duration.ofMillis(199));
        assertThat(((RoomView.Child) rooms.snapshot(code, "child")).round().mystery().opened()).isEmpty();
        clock.advance(Duration.ofMillis(1));
        var won = (RoomView.Child) rooms.buzz(code, "child", game, first.roundId(), first.attemptId(), 1L);
        var lost = (RoomView.Child) rooms.buzz(code, "friend", game, first.roundId(), first.attemptId(), 1L);
        assertThat(won.round().mystery().clock().self()).isTrue();
        assertThat(lost.round().mystery().clock().self()).isFalse();
        assertThat(lost.round().mystery().clock().speaker()).isEqualTo("An");
        assertThat(won.round().mystery().opened()).containsExactly(order.getFirst());
        assertThat(won.round().mystery().word()).isNull();
        clock.advance(Duration.ofSeconds(4));
        assertThat(command.apply(MYSTERY_RESUME, 2L).round().mystery().clock().phase()).isEqualTo(MysteryGame.Phase.BUZZED);
        assertThat(command.apply(MYSTERY_RETRY, 2L).round().mystery().clock().elapsedMs()).isEqualTo(200L);
        assertThat(command.apply(MYSTERY_PAUSE, 3L).round().mystery().clock().phase()).isEqualTo(MysteryGame.Phase.TEACHER_PAUSED);
        clock.advance(Duration.ofSeconds(12));
        assertThat(command.apply(MYSTERY_PAUSE, 3L).round().mystery().clock().elapsedMs()).isEqualTo(200L);
        assertThat(command.apply(MYSTERY_RESUME, 4L).round().mystery().clock().order()).isEqualTo(order);
        clock.advance(Duration.ofSeconds(20));
        var full = (RoomView.Child) rooms.snapshot(code, "friend");
        assertThat(full.round().mystery().clock().phase()).isEqualTo(MysteryGame.Phase.FULLY_REVEALED);
        assertThat(full.round().mystery().opened()).hasSize(100);
        assertThat(full.round().mystery().word()).isNull();
        assertThat(full.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(((RoomView.Child) rooms.buzz(code, "friend", game, first.roundId(), first.attemptId(), 5L))
            .round().mystery().clock().self()).isTrue();
        var correct = command.apply(MYSTERY_CORRECT, 6L);
        assertThat(correct.room().stars()).isOne();
        assertThat(correct.players()).filteredOn(player -> Boolean.TRUE.equals(player.correct())).extracting(RoomView.Player::name)
            .containsExactly("Binh");
        assertThat(command.apply(MYSTERY_CORRECT, 6L).room().revision()).isEqualTo(correct.room().revision());
        var next = command.apply(NEXT, 7L);
        assertThat(next.round().mystery().clock().phase()).isEqualTo(MysteryGame.Phase.READY);
        assertThat(next.round().mystery().opened()).isEmpty();
        assertError("STALE_ATTEMPT", () -> rooms.buzz(code, "child", game, first.roundId(), first.attemptId(), 5L));
    }

    @Test
    void missingLettersSynchronizeProgressHintsAndAttemptsWithoutAwardingTwice() {
        var settings = new MissingLetters.Settings(MissingLetters.Difficulty.HARD, 2, false);
        var deck = GameDeck.missingLetters(List.of(new Lesson.Card("aaaaaa", "", null, ""),
            new Lesson.Card("tree", "", null, "")), settings);
        String code = ((RoomView.Teacher) rooms.create("teacher", deck, "Words", "Mai", false, false)).room().code();
        rooms.join(code, "child", "rabbit", "An");
        rooms.join(code, "friend", "duck", "Binh");
        var round = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        String id = round.roundId();
        UUID attempt = round.attemptId();
        int position = round.letters().blanks().getFirst();
        String word = "TREE";
        String right = word.substring(position, position + 1);
        String wrong = round.letters().options().stream().filter(option -> !option.equals(right)).findFirst().orElseThrow();
        assertError("TEACHER_ONLY", () -> rooms.command(code, "child", LETTERS_HINT, id, attempt));
        assertError("CHILD_ONLY", () -> rooms.choose(code, "teacher", id, attempt, "A", position, 0));
        assertError("INVALID_CHOICE", () -> rooms.choose(code, "child", id, attempt, "!", position, 0));
        rooms.command(code, "teacher", LETTERS_HINT, id, attempt);
        var hinted = (RoomView.Child) rooms.snapshot(code, "child");
        assertThat(hinted.round().letters().hints().get(position)).hasSize(2).contains(right);
        assertThat(hinted.answerWord()).isNull();
        var missed = (RoomView.Child) rooms.choose(code, "child", id, attempt, wrong, position, 0);
        assertThat(missed.round().letters().filled()).containsEntry(position, wrong);
        assertThat(missed.round().letters().grades()).isNull();
        assertThat(missed.round().letters().correct()).isNull();
        assertThat(missed.round().letters().answer()).isNull();
        assertThat(rooms.choose(code, "child", id, attempt, wrong, position, 0)).isEqualTo(missed);
        int step = 1;
        for (int blank : round.letters().blanks()) rooms.choose(code, "child", id, attempt, word.substring(blank, blank + 1), blank, step++);
        var completed = (RoomView.Child) rooms.snapshot(code, "child");
        assertThat(completed.round().letters().complete()).isTrue();
        assertThat(completed.room().submittedCount()).isOne();
        assertThat(((RoomView.Child) rooms.snapshot(code, "friend")).round().letters().filled()).isEmpty();
        var progress = ((RoomView.Teacher) rooms.snapshot(code, "teacher")).players().getFirst().letters();
        assertThat(progress.step()).isEqualTo(step);
        rooms.choose(code, "friend", id, attempt, wrong, position, 0);
        var revealed = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, id, attempt);
        assertThat(revealed.room().stars()).isOne();
        assertThat(revealed.players().getFirst().letters().correct()).isTrue();
        var friendResult = ((RoomView.Child) rooms.snapshot(code, "friend")).round().letters();
        assertThat(friendResult.answer()).isEqualTo(word);
        assertThat(friendResult.filled()).containsEntry(position, wrong);
        assertThat(friendResult.grades()).containsEntry(position, false);
        assertThat(friendResult.correct()).isFalse();
        assertError("INVALID_STATE", () -> rooms.choose(code, "friend", id, attempt, "A", position, 1));
        var next = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, id, attempt);
        assertThat(next.round().letters().filled()).isEmpty();
        assertError("STALE_ATTEMPT", () -> rooms.choose(code, "child", id, attempt, "A", position, 0));
        var finished = (RoomView.Teacher) rooms.command(code, "teacher", SKIP_ROUND, next.round().roundId(), next.round().attemptId());
        assertThat(finished.room().state()).isEqualTo(FINISHED);
        assertThat(((RoomView.Child) rooms.snapshot(code, "child")).result().correctCount()).isOne();

        UUID finishedId = finished.room().gameId();
        assertError("TEACHER_ONLY", () -> rooms.command(code, "child", REPLAY_LETTERS, null, null, null, null, finishedId));
        assertError("STALE_GAME", () -> rooms.command(code, "teacher", REPLAY_LETTERS, null, null));
        var replayed = (RoomView.Teacher) rooms.command(code, "teacher", REPLAY_LETTERS, null, null, null, null, finishedId);
        assertThat(replayed.room().gameId()).isNotEqualTo(finishedId);
        assertThat(replayed.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(replayed.room().lettersSettings()).isEqualTo(settings);
        assertThat(replayed.room().stars()).isZero();
        assertThat(replayed.room().submittedCount()).isZero();
        assertThat(replayed.round().letters().filled()).isEmpty();
        assertThat(replayed.players()).extracting(RoomView.Player::id).containsExactlyElementsOf(
            finished.players().stream().map(RoomView.Player::id).toList());
        assertError("STALE_GAME", () -> rooms.command(code, "teacher", REPLAY_LETTERS, null, null, null, null, finishedId));
    }

    @Test
    void teacherSpeakingBlocksChoicesWithoutMovingTheOriginalChoiceWindow() {
        var timed = new RoomService(clock, Duration.ofHours(2), Duration.ofSeconds(3), updates::add);
        String code = ((RoomView.Teacher) timed.create("teacher", FARM)).room().code();
        timed.join(code, "child", "rabbit", "An");
        var open = (RoomView.Teacher) timed.command(code, "teacher", START, null, null);
        var round = open.round();
        UUID step = round.attemptId();
        String answer = farmAnswer(open);
        long version = open.room().pauseVersion();
        assertError("TEACHER_ONLY", () -> timed.setTeacherSpeaking(code, "child", true, step, version));

        var paused = (RoomView.Teacher) timed.setTeacherSpeaking(code, "teacher", true, step, version);
        assertThat(paused.room().teacherSpeaking()).isTrue();
        assertThat(paused.room().timing().choicesOpenAt()).isEqualTo(open.room().timing().choicesOpenAt());
        assertError("TEACHER_SPEAKING", () -> timed.choose(code, "child", round.roundId(), step, answer));

        var resumed = (RoomView.Teacher) timed.setTeacherSpeaking(code, "teacher", false, step, paused.room().pauseVersion());
        assertThat(resumed.room().teacherSpeaking()).isFalse();
        assertError("ROUND_NOT_READY", () -> timed.choose(code, "child", round.roundId(), step, answer));
        assertError("STALE_PAUSE", () -> timed.setTeacherSpeaking(code, "teacher", true, step, version));
        clock.advance(Duration.ofSeconds(3));
        timed.choose(code, "child", round.roundId(), step, answer);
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
        var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var round = started.round();
        String answer = farmAnswer(started);
        rooms.choose(code, "old", round.roundId(), round.attemptId(), answer);
        rooms.choose(code, "p0", round.roundId(), round.attemptId(), answer);
        rooms.choose(code, "p1", round.roundId(), round.attemptId(), answer);
        rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId());
        assertError("TEACHER_ONLY", () -> rooms.issueRejoinCode(code, "old", seat.id()));
        var ticket = rooms.issueRejoinCode(code, "teacher", seat.id());
        assertError("REJOIN_ALREADY_JOINED", () -> rooms.rejoin(code, "p2", ticket.code()));
        var moved = (RoomView.Child) rooms.rejoin(code, "new", ticket.code());
        assertThat(moved.name()).isEqualTo("An");
        assertThat(moved.avatar()).isEqualTo("rabbit");
        assertThat(moved.selection()).isEqualTo(answer);
        assertThat(moved.room().playerCount()).isEqualTo(6);
        assertThat(moved.room().stars()).isOne();
        assertThat(((RoomView.Teacher) rooms.snapshot(code, "teacher")).players().getFirst().id()).isEqualTo(seat.id());
        assertThat(rooms.snapshot(code, "old")).isInstanceOf(RoomView.Guest.class);
        assertError("CHILD_ONLY", () -> rooms.choose(code, "old", round.roundId(), round.attemptId(), answer));
        assertError("REJOIN_INVALID", () -> rooms.rejoin(code, "third", ticket.code()));

        var second = ((RoomView.Teacher) rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId())).round();
        var third = ((RoomView.Teacher) rooms.command(code, "teacher", SKIP_ROUND, second.roundId(), second.attemptId())).round();
        rooms.command(code, "teacher", SKIP_ROUND, third.roundId(), third.attemptId());
        var finished = (RoomView.Child) rooms.snapshot(code, "new");
        var finishedTicket = rooms.issueRejoinCode(code, "teacher", seat.id());
        var finishedMoved = (RoomView.Child) rooms.rejoin(code, "last-browser", finishedTicket.code());
        assertThat(finishedMoved.result()).isEqualTo(finished.result());
        assertThat(finishedMoved.rewards()).isEqualTo(finished.rewards());
        assertThat(finishedMoved.rewards().sessionStars()).isEqualTo(2);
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
        for (int i = 0; i < 3; i++) {
            assertError("REJOIN_INVALID", () -> rooms.rejoin(code, "new", "invalid"));
        }
        assertError("REJOIN_LIMIT", () -> rooms.rejoin(code, "new", current.code()));
        assertThat(rooms.rejoin(code, "another-browser", current.code())).isInstanceOf(RoomView.Child.class);
        for (int i = 0; i < 60; i++) {
            String session = "guess-" + i;
            assertError("REJOIN_INVALID", () -> rooms.rejoin(code, session, "another-source", "invalid"));
        }
        var next = rooms.issueRejoinCode(code, "teacher", player);
        assertError("REJOIN_LIMIT", () -> rooms.rejoin(code, "fresh", "another-source", next.code()));
        clock.advance(Duration.ofMinutes(1));
        assertThat(rooms.rejoin(code, "new", "another-source", next.code())).isInstanceOf(RoomView.Child.class);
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
    void screenPreviewIsPrivateAndTracksPlayerActivity() {
        var created = (RoomView.Teacher) rooms.create("teacher", FARM);
        String code = created.room().code();
        UUID gameId = created.room().gameId();
        rooms.join(code, "an", "rabbit", "An");
        rooms.join(code, "bao", "duck", "Bảo");
        var roster = ((RoomView.Teacher) rooms.snapshot(code, "teacher")).players();
        UUID playerId = roster.getFirst().id();

        assertError("TEACHER_ONLY", () -> rooms.screens(code, "bao"));
        assertError("TEACHER_ONLY", () -> rooms.screen(code, "bao", playerId));
        assertError("CHILD_ONLY", () -> rooms.updateScreen(code, "guest", gameId, true));
        assertError("INVALID_REQUEST", () -> rooms.updateScreen(code, "an", gameId, null));
        assertThat(rooms.screens(code, "teacher").getFirst().status()).isEqualTo(RoomView.ScreenStatus.UNKNOWN);

        rooms.updateScreen(code, "an", gameId, false);
        var preview = rooms.screen(code, "teacher", playerId);
        assertThat(preview.view().name()).isEqualTo("An");
        assertThat(preview.screen().status()).isEqualTo(RoomView.ScreenStatus.BACKGROUND);
        var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        rooms.choose(code, "bao", started.round().roundId(), started.round().attemptId(), "cow");
        rooms.updateScreen(code, "an", gameId, true);
        var playing = rooms.screen(code, "teacher", playerId);
        assertThat(playing.view().selection()).isNull();
        assertThat(playing.view().answer()).isNull();
        assertThat(playing.screen().status()).isEqualTo(RoomView.ScreenStatus.VISIBLE);
        clock.advance(Duration.ofSeconds(61));
        assertThat(rooms.screens(code, "teacher").getFirst().status()).isEqualTo(RoomView.ScreenStatus.STALE);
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
        String answer = farmAnswer(started);
        var fast = (RoomView.Child) timed.choose(code, "fast", first.roundId(), first.attemptId(), answer);
        assertThat(fast.correct()).isNull();
        assertThat(fast.answer()).isNull();
        clock.advance(Duration.ofSeconds(20));
        timed.tickRooms();
        var slow = (RoomView.Child) timed.choose(code, "slow", first.roundId(), first.attemptId(), differentChoice(first, answer));
        assertThat(slow.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(slow.correct()).isNull();
        assertThat(slow.answer()).isNull();

        assertError("TEACHER_ONLY", () -> timed.command(code, "fast", REVEAL, first.roundId(), first.attemptId()));
        timed.command(code, "teacher", REVEAL, first.roundId(), first.attemptId());
        var result = (RoomView.Child) timed.snapshot(code, "fast");
        assertThat(result.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(result.answer()).isEqualTo(answer);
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
        String target = started.prompt().contains("red") ? "red" : "green";
        var an = (RoomView.Child) rooms.snapshot(code, "an");
        assertThat(an.relay().canAct()).isTrue();
        assertThat(an.relay().carried()).isNull();
        assertThat(an.answer()).isNull();
        rooms.requireRoundImage(code, "bao", blueImage);
        assertError("IMAGE_NOT_FOUND", () -> rooms.requireRoundImage(code, "guest", blueImage));

        String right = first.options().stream().filter(id -> first.choiceWords().get(id).equals(target)).findFirst().orElseThrow();
        String wrong = first.options().stream().filter(id -> !id.equals(right)).findFirst().orElseThrow();
        assertError("RELAY_WAIT_TURN", () -> rooms.choose(code, "bao", first.roundId(), first.attemptId(), right));
        assertError("INVALID_STATE", () -> rooms.command(code, "teacher", RELAY_HANDOFF, first.roundId(), first.attemptId()));
        assertError("RELAY_TRY_AGAIN", () -> rooms.choose(code, "an", first.roundId(), first.attemptId(), wrong));
        assertThat(rooms.snapshot(code, "teacher")).isEqualTo(started);
        rooms.choose(code, "an", first.roundId(), first.attemptId(), right);
        var ready = (RoomView.Child) rooms.snapshot(code, "bao");
        assertThat(ready.relay().stage()).isEqualTo(RoomView.RelayStage.READY);
        assertThat(ready.relay().carried().word()).isEqualTo(target);
        assertThat(ready.relay().canAct()).isFalse();
        assertError("RELAY_WAIT_TURN", () -> rooms.choose(code, "bao", first.roundId(), first.attemptId(), "left"));
        assertError("TEACHER_ONLY", () -> rooms.command(code, "an", RELAY_HANDOFF, first.roundId(), first.attemptId()));

        var placing = (RoomView.Teacher) rooms.command(code, "teacher", RELAY_HANDOFF, first.roundId(), first.attemptId());
        assertThat(placing.prompt()).isEqualTo("Put “" + target + "” next to “blue”.");
        assertError("RELAY_WAIT_TURN", () -> rooms.choose(code, "an", first.roundId(), first.attemptId(), "left"));
        assertError("RELAY_TRY_AGAIN", () -> rooms.choose(code, "bao", first.roundId(), first.attemptId(), "right"));
        var placed = (RoomView.Child) rooms.choose(code, "bao", first.roundId(), first.attemptId(), "left");
        assertThat(placed.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(placed.room().stars()).isEqualTo(1);
        assertThat(placed.rewards().gameStars()).isEqualTo(2);
        assertThat(((RoomView.Child) rooms.snapshot(code, "an")).rewards().gameStars()).isEqualTo(2);
        assertThat(placed.relay().slots().getFirst().placed()).extracting(RoomView.RelayTile::word).containsExactly(target);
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
        assertError("ROOM_FINISHED", () -> rooms.choose(code, "bao", second.roundId(), second.attemptId(), wrong));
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
    void speakingRoundRewardsTeacherMarksImmediatelyAndKeepsTheAnswerPrivateUntilReveal() {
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
        assertThat(privateView.correct()).isTrue();
        assertThat(privateView.rewards().gameStars()).isEqualTo(2);
        assertThat(marked.players().getLast().rewards().gameStars()).isEqualTo(1);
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
    void missedAnswersLeaveTheLessonOrderAndLengthIntactEvenWithTheLegacyFlag() {
        var deck = GameDeck.build(GameDeck.Mode.MEANING_WORD, 2, List.of(
            new Lesson.Card("sunny", "Có nắng", null, ""),
            new Lesson.Card("rainy", "Có mưa", null, ""),
            new Lesson.Card("cloudy", "Nhiều mây", null, ""),
            new Lesson.Card("windy", "Có gió", null, "")), false);
        String code = ((RoomView.Teacher) rooms.create("teacher", deck, "Weather", "Mai", false, true)).room().code();
        rooms.join(code, "first", "rabbit", "first");
        var round = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        assertThat(round.room().totalRounds()).isEqualTo(4);
        var incorrect = submitWordAndReveal(code, round, false);
        assertThat(incorrect.room().totalRounds()).isEqualTo(4);
        assertThat(incorrect.room().stars()).isZero();
        assertThat(((RoomView.Teacher) rooms.snapshot(code, "teacher")).roundPassed()).isFalse();
        round = (RoomView.Teacher) rooms.command(code, "teacher", RETRY, round.round().roundId(), round.round().attemptId());
        assertThat(submitWordAndReveal(code, round, false).room().totalRounds()).isEqualTo(4);

        var spoken = new ArrayList<String>();
        spoken.add(round.prompt());
        for (int i = 0; i < 2; i++) {
            round = next(code, round);
            spoken.add(round.prompt());
            assertThat(round.round().review()).isFalse();
            submitWordAndReveal(code, round, true);
        }
        round = next(code, round);
        spoken.add(round.prompt());
        assertThat(spoken).containsExactlyInAnyOrder("sunny", "rainy", "cloudy", "windy");
        assertThat(round.round().review()).isFalse();
        var extended = submitWordAndReveal(code, round, false).room();
        assertThat(extended.totalRounds()).isEqualTo(4);
        assertThat(extended.stars()).isEqualTo(2);
        var finished = next(code, round);
        assertThat(finished.room().state()).isEqualTo(FINISHED);
        assertThat(finished.room().totalRounds()).isEqualTo(4);
    }

    private RoomView.Teacher submitWordAndReveal(String code, RoomView.Teacher current, boolean correct) {
        var round = current.round();
        var choice = round.options().stream()
            .filter(option -> current.prompt().equals(round.labels().get(option)) == correct).findFirst().orElseThrow();
        rooms.choose(code, "first", round.roundId(), round.attemptId(), choice);
        return reveal(code, round);
    }

    private static Lesson.Card farmCard(RoomView.Teacher view) {
        return FARM.cards().stream().filter(card -> card.readPrompt().equals(view.prompt())).findFirst().orElseThrow();
    }

    private static String farmAnswer(RoomView.Teacher view) { return farmCard(view).word(); }

    private static String differentChoice(RoomView.Round round, String answer) {
        return round.options().stream().filter(option -> !option.equals(answer)).findFirst().orElseThrow();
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
        rooms.choose(code, "first", round.round().roundId(), round.round().attemptId(), differentChoice(round.round(), farmAnswer(round)));
        rooms.choose(code, "first", round.round().roundId(), round.round().attemptId(), differentChoice(round.round(), farmAnswer(round)));
        rooms.choose(code, "second", round.round().roundId(), round.round().attemptId(), differentChoice(round.round(), farmAnswer(round)));
        var firstCard = farmCard(round);
        reveal(code, round.round());
        round = (RoomView.Teacher) rooms.command(code, "teacher", RETRY, round.round().roundId(), round.round().attemptId());
        rooms.choose(code, "first", round.round().roundId(), round.round().attemptId(), farmAnswer(round));
        rooms.choose(code, "second", round.round().roundId(), round.round().attemptId(), farmAnswer(round));
        reveal(code, round.round());

        clock.advance(Duration.ofSeconds(1));
        round = next(code, round);
        var secondCard = farmCard(round);
        rooms.join(code, "late", "pig", "Linh");
        rooms.choose(code, "first", round.round().roundId(), round.round().attemptId(), farmAnswer(round));
        rooms.choose(code, "second", round.round().roundId(), round.round().attemptId(), differentChoice(round.round(), farmAnswer(round)));
        rooms.choose(code, "late", round.round().roundId(), round.round().attemptId(), farmAnswer(round));
        reveal(code, round.round());
        rooms.command(code, "teacher", KICK, null, null, "duck");
        rooms.join(code, "second", "goat", "Gia Bảo");

        round = next(code, round);
        rooms.choose(code, "first", round.round().roundId(), round.round().attemptId(), farmAnswer(round));
        rooms.choose(code, "late", round.round().roundId(), round.round().attemptId(), differentChoice(round.round(), farmAnswer(round)));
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
        assertThat(rejoined.mistakes()).extracting(RoomView.Word::word).containsExactly(firstCard.word(), secondCard.word());
        assertThat(report.hardWords()).containsExactly(
            new RoomView.HardWord(new RoomView.Word(firstCard.word(), firstCard.meaning()), 2),
            new RoomView.HardWord(new RoomView.Word(farmCard(round).word(), farmCard(round).meaning()), 1));
        assertThat(((RoomView.Teacher) rooms.snapshot(code, "teacher")).report()).isEqualTo(report);
        assertError("TEACHER_ONLY", () -> rooms.reviewLesson(code, "first"));
        var review = rooms.reviewLesson(code, "teacher");
        assertThat(review.cards()).containsExactly(firstCard, farmCard(round));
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
        String answer = farmAnswer(first);
        String wrong = differentChoice(first.round(), answer);
        var choice = (RoomView.Child) rooms.choose(code, "first", roundId, attemptId, wrong);
        assertThat(choice.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(choice.room().submittedCount()).isEqualTo(1);
        assertThat(choice.correct()).isNull();
        assertThat(choice.answer()).isNull();
        var repeat = (RoomView.Child) rooms.choose(code, "first", roundId, attemptId, wrong);
        assertThat(repeat.room().revision()).isEqualTo(choice.room().revision());
        assertError("ALREADY_CHOSEN", () -> rooms.choose(code, "first", roundId, attemptId, answer));
        var last = (RoomView.Child) rooms.choose(code, "second", roundId, attemptId, wrong);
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
        assertError("STALE_ATTEMPT", () -> rooms.choose(code, "first", roundId, attemptId, answer));
        rooms.choose(code, "first", roundId, retry.round().attemptId(), answer);
        rooms.choose(code, "second", roundId, retry.round().attemptId(), wrong);
        var secondReveal = reveal(code, retry.round());
        assertThat(secondReveal.room().stars()).isEqualTo(1);

        var view = secondReveal;
        for (int round = 2; round <= 3; round++) {
            view = (RoomView.Teacher) rooms.command(code, "teacher", NEXT,
                view.round().roundId(), view.round().attemptId());
            assertThat(view.round().number()).isEqualTo(round);
            String nextAnswer = farmAnswer(view);
            rooms.choose(code, "first", view.round().roundId(), view.round().attemptId(), nextAnswer);
            rooms.choose(code, "second", view.round().roundId(), view.round().attemptId(), nextAnswer);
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
        var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var round = started.round();
        String answer = farmAnswer(started);
        var late = (RoomView.Child) rooms.join(code, "late", "goat", "late");
        assertThat(late.round()).isEqualTo(round);
        rooms.choose(code, "late", round.roundId(), round.attemptId(), differentChoice(round, answer));
        var refresh = (RoomView.Child) rooms.join(code, "late", "pig", "late");
        assertThat(refresh.avatar()).isEqualTo("goat");
        assertThat(refresh.selection()).isEqualTo(differentChoice(round, answer));
        assertThat(refresh.room().state()).isEqualTo(ROUND_OPEN);
        assertThat(refresh.room().playerCount()).isEqualTo(2);
        assertThat(refresh.correct()).isNull();
        assertThat(((RoomView.Teacher) rooms.snapshot(code, "teacher")).players()).hasSize(2);
        rooms.join(code, "third", "pig", "third");
        rooms.choose(code, "first", round.roundId(), round.attemptId(), differentChoice(round, answer));
        rooms.choose(code, "third", round.roundId(), round.attemptId(), differentChoice(round, answer));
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
        var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var round = started.round();
        String answer = farmAnswer(started);
        assertError("TEACHER_ONLY", () -> rooms.command(code, "first", REVEAL, round.roundId(), round.attemptId()));
        var empty = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId());
        assertThat(empty.room().state()).isEqualTo(ROUND_REVEALED);
        assertThat(empty.room().stars()).isZero();
        assertThat(empty.room().submittedCount()).isZero();
        var retry = ((RoomView.Teacher) rooms.command(code, "teacher", RETRY, round.roundId(), round.attemptId())).round();
        assertError("STALE_ATTEMPT", () -> rooms.command(code, "teacher", REVEAL, round.roundId(), round.attemptId()));
        rooms.choose(code, "first", retry.roundId(), retry.attemptId(), answer);
        var early = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, retry.roundId(), retry.attemptId());
        assertThat(early.room().stars()).isEqualTo(1);
        assertThat(early.room().submittedCount()).isEqualTo(1);
        var skipped = (RoomView.Child) rooms.snapshot(code, "second");
        assertThat(skipped.answer()).isEqualTo(answer);
        assertThat(skipped.correct()).isNull();
        assertThat(skipped.selection()).isNull();
        clock.advance(Duration.ofMinutes(1));
        rooms.tickRooms();
        assertThat(rooms.snapshot(code, "teacher")).isEqualTo(early);
        assertError("INVALID_STATE", () -> rooms.choose(code, "second", retry.roundId(), retry.attemptId(), answer));
        var again = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, retry.roundId(), retry.attemptId());
        assertThat(again.room().revision()).isEqualTo(early.room().revision());

        var secondRetry = ((RoomView.Teacher) rooms.command(code, "teacher", RETRY, retry.roundId(), retry.attemptId())).round();
        rooms.choose(code, "first", secondRetry.roundId(), secondRetry.attemptId(), answer);
        rooms.choose(code, "second", secondRetry.roundId(), secondRetry.attemptId(), answer);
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
        var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var round = started.round();
        String answer = farmAnswer(started);
        rooms.choose(code, "first", round.roundId(), round.attemptId(), answer);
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
        String answer = farmAnswer(playing);
        rooms.choose(code, "first", round.roundId(), round.attemptId(), answer);
        rooms.choose(code, "second", round.roundId(), round.attemptId(), differentChoice(round, answer));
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
            current -> new RoomService.GameSetup(speaking, "Nói theo", false));
        assertThat(lobby.room().code()).isEqualTo(code);
        assertThat(lobby.room().state()).isEqualTo(LOBBY);
        assertThat(lobby.room().gameId()).isNotEqualTo(gameId);
        assertThat(lobby.room().stars()).isZero();
        assertThat(lobby.room().submittedCount()).isZero();
        assertThat(lobby.players()).extracting(RoomView.Player::id).containsExactlyElementsOf(
            finished.players().stream().map(RoomView.Player::id).toList());
        assertThat(lobby.players()).extracting(player -> player.rewards().sessionStars()).containsExactly(2, 1);
        assertThat(lobby.players()).allSatisfy(player -> assertThat(player.rewards().gameStars()).isZero());
        assertThat(lobby.pastGames()).singleElement().satisfies(game -> assertThat(game.report()).isEqualTo(finished.report()));
        assertThat(rooms.reviewLesson(code, "teacher", gameId).cards()).extracting(Lesson.Card::word).containsExactly(farmCard(second).word());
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
        assertThat(newFinished.players()).extracting(player -> player.rewards().sessionStars()).containsExactly(2, 3);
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
            assertThat(child.round().choiceWords()).isNull();
            assertThat(child.spokenPrompt()).isEqualTo(teacher.prompt());
            assertThat(child.answerWord()).isNull();
            assertThat(child.answer()).isNull();
            var round = teacher.round();
            String correct = round.choiceWords().entrySet().stream().filter(entry -> entry.getValue().equals(child.spokenPrompt()))
                .findFirst().orElseThrow().getKey();
            assertThat(round.choiceWords()).containsEntry(correct, teacher.prompt());
            var choice = (RoomView.Child) rooms.choose(code, "first", round.roundId(), round.attemptId(), correct);
            assertThat(choice.correct()).isNull();
            assertThat(choice.answer()).isNull();
            reveal(code, round);
            var revealed = (RoomView.Child) rooms.snapshot(code, "first");
            assertThat(revealed.answerWord()).isEqualTo(teacher.prompt());
            assertThat(revealed.answer()).isEqualTo(correct);
            assertThat(revealed.round().choiceWords()).containsEntry(correct, teacher.prompt());
            assertThat(revealed.correct()).isTrue();
            assertThat(revealed.room().stars()).isEqualTo(number);
            seen.add(revealed.answerWord());
            teacher = (RoomView.Teacher) rooms.command(code, "teacher", NEXT, round.roundId(), round.attemptId());
        }
        assertThat(teacher.room().state()).isEqualTo(FINISHED);
        assertThat(seen).containsExactlyInAnyOrder("apple", "banana", "orange", "star");
    }

    @Test
    void pointerTargetsRequireTheTeacherCurrentRunAndPublicContent() {
        var lobby = (RoomView.Teacher) rooms.create("teacher", FARM);
        String code = lobby.room().code();
        rooms.join(code, "pupil", "rabbit", "An");
        var active = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
        var attempt = active.round().attemptId();
        var game = active.room().gameId();
        var prompt = new RoomSockets.Pointer(game, attempt, "ROUND_OPEN", "prompt", .2, .7, false, false);
        assertThat(rooms.pointerAudience(code, "teacher", prompt)).containsExactly("pupil");
        var speaker = new RoomSockets.Pointer(game, attempt, "ROUND_OPEN", "speaker:teacher-prompt", .3, .7, false, false);
        assertThat(rooms.pointerAudience(code, "teacher", speaker)).containsExactly("pupil");
        assertError("TEACHER_ONLY", () -> rooms.pointerAudience(code, "pupil", speaker));
        assertError("TEACHER_ONLY", () -> rooms.pointerAudience(code, "pupil", prompt));
        assertError("STALE_GAME", () -> rooms.pointerAudience(code, "teacher",
            new RoomSockets.Pointer(UUID.randomUUID(), attempt, "ROUND_OPEN", "prompt", .2, .7, false, false)));
        assertThat(rooms.pointerAudience(code, "teacher",
            new RoomSockets.Pointer(game, UUID.randomUUID(), "ROUND_OPEN", "prompt", .2, .7, false, false))).isEmpty();
        assertThat(rooms.pointerAudience(code, "teacher",
            new RoomSockets.Pointer(game, attempt, "ROUND_OPEN", "answer-word", .2, .7, false, false))).isEmpty();
        assertThat(rooms.pointerAudience(code, "teacher",
            new RoomSockets.Pointer(game, attempt, "ROUND_OPEN", "art:answer-word", .2, .7, false, false))).isEmpty();
        assertThat(rooms.pointerAudience(code, "teacher",
            new RoomSockets.Pointer(game, attempt, "ROUND_OPEN", "board:options", .2, .7, false, false))).containsExactly("pupil");
        assertThat(rooms.pointerAudience(code, "teacher",
            new RoomSockets.Pointer(game, attempt, "ROUND_OPEN", "board:fuel", .2, .7, false, false))).isEmpty();
        assertThat(new RoomSockets.Pointer(game, attempt, "ROUND_OPEN", "prompt", -.1, .7, false, false).valid()).isFalse();
        assertThat(active.revealedCard()).isNull();
        var result = (RoomView.Teacher) rooms.command(code, "teacher", REVEAL, active.round().roundId(), attempt);
        assertThat(result.revealedCard().word()).isNotBlank();
        assertThat(rooms.pointerAudience(code, "teacher", prompt)).isEmpty();
        assertThat(rooms.pointerAudience(code, "teacher",
            new RoomSockets.Pointer(game, attempt, "ROUND_REVEALED", "speaker:option:" + result.answer(), .2, .7, false, false)))
            .containsExactly("pupil");
        assertThat(rooms.pointerAudience(code, "teacher",
            new RoomSockets.Pointer(game, attempt, "ROUND_REVEALED", "answer-word", .2, .7, false, false))).containsExactly("pupil");
    }

    @Test
    void pointerTargetsMatchSentenceWordsAndSlotsInTheCurrentAttempt() {
        var item = new SentenceBuilder.Item(UUID.randomUUID(), "I see a rabbit.", "", "I see a ___.", "rabbit",
            List.of("cow"), false, "", true);
        for (var kind : SentenceBuilder.Kind.values()) {
            var question = SentenceBuilder.question(item, List.of(item), kind, 2);
            var lobby = (RoomView.Teacher) rooms.create("teacher", GameDeck.sentences(List.of(question), List.of()));
            String code = lobby.room().code();
            rooms.join(code, "pupil", "rabbit", "An");
            var started = (RoomView.Teacher) rooms.command(code, "teacher", START, null, null);
            var game = started.room().gameId();
            var attempt = started.round().attemptId();
            String option = question.options().getFirst();
            boolean order = kind == SentenceBuilder.Kind.ORDER;
            for (String target : order ? List.of("board:sentence", "sentence-slot:0", "sentence-word:" + option)
                    : List.of("board:sentence", "sentence-blank", "sentence-text:2", "option:" + option)) {
                assertThat(rooms.pointerAudience(code, "teacher",
                    new RoomSockets.Pointer(game, attempt, "ROUND_OPEN", target, .3, .6, false, false))).containsExactly("pupil");
            }
            for (String target : List.of("sentence-slot:999", "sentence-text:3", "sentence-word:unknown")) {
                assertThat(rooms.pointerAudience(code, "teacher",
                    new RoomSockets.Pointer(game, attempt, "ROUND_OPEN", target, .3, .6, false, false))).isEmpty();
            }
        }
    }

    @Test
    void pointerTargetsSwitchFromAdventureRoadToTheActiveStation() {
        var picture = new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a1");
        var cards = List.of(new Lesson.Card("rabbit", "", picture, ""), new Lesson.Card("cow", "", picture, ""));
        var deck = WordRace.build(cards, cards, 4,
            new WordRace.Settings(WordRace.Mode.CUSTOM, java.util.Set.of(WordRace.Type.PICTURE_WORD), WordRace.Gameplay.ADVENTURE), List.of());
        var lobby = (RoomView.Teacher) rooms.create("teacher", deck);
        String code = lobby.room().code();
        UUID game = lobby.room().gameId();
        rooms.join(code, "child", "rabbit", "An");
        rooms.socketPresence(code, "child", "pointer-socket", true);
        rooms.command(code, "teacher", START, null, null);
        var road = new RoomSockets.Pointer(game, game, "ROUND_OPEN", "board:adventure-road", .2, .7, false, false);
        assertThat(rooms.pointerAudience(code, "teacher", road)).containsExactly("child");
        var station = enterAdventureStation(code, game, 0);
        assertThat(rooms.pointerAudience(code, "teacher", road)).isEmpty();
        var activeBoard = station.room().race().adventure().service() == AdventureRace.Service.FUEL ? "board:fuel" : "board:repair";
        assertThat(rooms.pointerAudience(code, "teacher",
            new RoomSockets.Pointer(game, station.round().attemptId(), "ROUND_OPEN", activeBoard, .2, .7, false, false))).containsExactly("child");
    }

    @Test
    void concurrentChoicesStayPrivateUntilTeacherRevealsOnce() throws Exception {
        var parallelRooms = new RoomService(clock, Duration.ofHours(2),
            Duration.ZERO, event -> {});
        String code = ((RoomView.Teacher) parallelRooms.create("teacher", FARM)).room().code();
        parallelRooms.join(code, "first", "rabbit", "first");
        parallelRooms.join(code, "second", "duck", "second");
        var started = (RoomView.Teacher) parallelRooms.command(code, "teacher", START, null, null);
        var round = started.round();
        String answer = farmAnswer(started);
        String wrong = differentChoice(round, answer);
        assertThat(race(
            () -> ((RoomView.Child) parallelRooms.choose(code, "first", round.roundId(), round.attemptId(), answer)).room().state().name(),
            () -> ((RoomView.Child) parallelRooms.choose(code, "second", round.roundId(), round.attemptId(), wrong)).room().state().name()))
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
        var secondImage = new Lesson.Picture(Lesson.PictureKind.UPLOAD, UUID.randomUUID().toString());
        var image = new Lesson.Picture(Lesson.PictureKind.UPLOAD, imageId.toString());
        var deck = GameDeck.build(GameDeck.Mode.PICTURE_WORD, 2, List.of(
            new Lesson.Card("rainy", "Có mưa", image, null),
            new Lesson.Card("sunny", "Có nắng", secondImage, null)), false);
        String code = ((RoomView.Teacher) rooms.create("teacher", deck)).room().code();
        rooms.join(code, "first", "rabbit", "An");
        rooms.join(code, "second", "duck", "Bảo");
        var round = ((RoomView.Teacher) rooms.command(code, "teacher", START, null, null)).round();
        boolean rainy = round.cluePicture().equals(image);
        String answer = rainy ? "rainy" : "sunny";
        String incorrect = rainy ? "sunny" : "rainy";
        UUID revealedImage = UUID.fromString(round.cluePicture().value());
        String correct = round.options().stream().filter(option -> round.labels().get(option).equals(answer)).findFirst().orElseThrow();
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
            new RoomView.MissedQuestion(1, null, round.cluePicture(), incorrect, answer))));
        rooms.requireRoundImage(code, "second", revealedImage);
        assertError("IMAGE_NOT_FOUND", () -> rooms.requireRoundImage(code, "first", revealedImage));
        assertError("IMAGE_NOT_FOUND", () -> rooms.requireRoundImage(code, "guest", revealedImage));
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
