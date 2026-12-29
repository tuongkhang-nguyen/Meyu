package com.littleenglishquest;

import static org.assertj.core.api.Assertions.*;

import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.context.ApplicationEventPublisher;
import tools.jackson.databind.json.JsonMapper;

class PupilTest {
    private static final String TEACHER = "teacher";
    private static final int RUG = KidPrices.ALL.items().get("rug");
    @TempDir Path root;
    private final JsonMapper json = JsonMapper.builder().build();
    private PupilStore pupils;
    private RoomService rooms;

    @BeforeEach
    void open() {
        ApplicationEventPublisher events = event -> { if (event instanceof PupilStore.Changed changed) rooms.pupilChanged(changed); };
        pupils = new PupilStore(root.toString(), json, Clock.systemUTC(), new DataMaintenance(root.toString()), events);
        rooms = new RoomService(Clock.systemUTC(), Duration.ofHours(2), Duration.ZERO, events, pupils);
    }

    private static Pupil.State look(String color, int spent, String... owned) {
        return new Pupil.State(Map.of("hair", "bob", "topColor", color), List.of(owned), List.of("bedroom"), Map.of(), "", Map.of(), "", spent);
    }

    private Pupil child(String name) { return pupils.create(name, "", "girl", look("#7cc3a2", 0)); }

    private String room(boolean oneToOne, UUID... ids) {
        var setup = new RoomService.GameSetup(GameDeck.prepare(GameDeck.Mode.FARM, null), null, false);
        return ((RoomView.Teacher) rooms.create(TEACHER, setup, "Lan", oneToOne, true, WebsiteSettings.Look.defaults(), WebsiteSettings.Sound.defaults(),
            List.of(ids))).room().code();
    }

    private RoomView.Teacher teacher(String code) { return (RoomView.Teacher) rooms.snapshot(code, TEACHER); }

    private void star(String code) {
        rooms.reward(code, TEACHER, teacher(code).players().getFirst().id(), UUID.randomUUID());
    }

    private int wallet(Pupil pupil) { return pupils.get(pupil.id()).wallet(); }

    private static void rejects(String code, org.assertj.core.api.ThrowableAssert.ThrowingCallable action) {
        assertThatThrownBy(action).isInstanceOfSatisfying(RoomError.class, error -> assertThat(error.code).isEqualTo(code));
    }

    private static RoomSockets.Place at(String space, Boolean touched, Boolean out) {
        return new RoomSockets.Place("home", space, space, null, "cat", null, "rug", 4, 50.0, 80.0, null, null, List.of("lamp"), null, touched, out);
    }

    @Test
    void theTeacherFollowsEachChildAndPointsForOneAtATime() {
        var an = child("An");
        var bo = child("Bo");
        String code = room(false, an.id(), bo.id());
        rooms.join(code, "an", null, null, an.id());
        rooms.join(code, "bo", null, null, bo.id());
        var game = teacher(code).room().gameId();
        assertThat(rooms.childPlace(code, "an", at("bedroom", true, null))).isNull();
        var early = new RoomSockets.Pointer(game, an.id(), "LOBBY", "kid:card:rug", .5, .5, true, null);
        assertThat(rooms.pointerAudience(code, TEACHER, early)).isEmpty();

        rooms.openSpace(code, TEACHER, true);
        var update = rooms.childPlace(code, "an", at("kitchen", null, null));
        assertThat(update.teacher()).isEqualTo(TEACHER);
        assertThat(update.place().p()).isEqualTo(an.id());
        assertThat(update.place().f().s()).isEqualTo("kitchen");
        rejects("CHILD_ONLY", () -> rooms.childPlace(code, TEACHER, at("kitchen", true, null)));
        rejects("CHILD_ONLY", () -> rooms.childPlace(code, "stranger", at("kitchen", true, null)));
        assertThat(rooms.childPlaces(code, TEACHER)).extracting(RoomService.ChildPlace::p).containsExactly(an.id());
        assertThat(rooms.childPlaces(code, "bo")).isEmpty();

        for (String target : java.util.Arrays.asList(null, "board:kid-stage", "kid:card:rug"))
            assertThat(rooms.pointerAudience(code, TEACHER, new RoomSockets.Pointer(game, bo.id(), "LOBBY", target, .5, .5, true, null))).containsExactly("bo");
        assertThat(rooms.pointerAudience(code, TEACHER, new RoomSockets.Pointer(game, bo.id(), "LOBBY", "prompt", .5, .5, true, null))).isEmpty();
        assertThat(rooms.pointerAudience(code, TEACHER, new RoomSockets.Pointer(game, UUID.randomUUID(), "LOBBY", "kid:card:rug", .5, .5, true, null))).isEmpty();
        rejects("TEACHER_ONLY", () -> rooms.pointerAudience(code, "an", early));

        rooms.openSpace(code, TEACHER, false);
        assertThat(rooms.pointerAudience(code, TEACHER, early)).isEmpty();
        rooms.openSpace(code, TEACHER, true);
        assertThat(rooms.childPlaces(code, TEACHER)).isEmpty();
    }

    @Test
    void aPlaceOnlyHoldsShortNamesAndPositionsInsideThePicture() {
        assertThat(at("kitchen", true, null).valid()).isTrue();
        assertThat(new RoomSockets.Place(null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, true).valid()).isTrue();
        assertThat(at("<b>kitchen</b>", true, null).valid()).isFalse();
        assertThat(at("k".repeat(41), true, null).valid()).isFalse();
        assertThat(new RoomSockets.Place("home", null, null, null, null, null, null, 200, null, null, null, null, null, null, null, null).valid()).isFalse();
        assertThat(new RoomSockets.Place("home", null, null, null, null, null, null, 4, 101.0, 5.0, null, null, null, null, null, null).valid()).isFalse();
        assertThat(new RoomSockets.Place("home", null, null, null, null, null, null, 4, null, null, null, null, java.util.Arrays.asList("lamp", null), null, null, null).valid()).isFalse();
    }

    @Test
    void childJoinsWithTheCharacterTheTeacherChose() {
        var an = child("An");
        String code = room(true, an.id());
        var guest = (RoomView.Guest) rooms.snapshot(code, "kid");
        assertThat(guest.avatars()).isEmpty();
        assertThat(guest.seats()).containsExactly(new RoomView.Seat(an.id(), "kid:hair=bob;topColor=~7cc3a2;", "An", false));
        rejects("PUPIL_NOT_IN_ROOM", () -> rooms.join(code, "kid", "rabbit", "Someone"));
        rejects("PUPIL_NOT_IN_ROOM", () -> rooms.join(code, "kid", null, null, UUID.randomUUID()));

        var joined = (RoomView.Child) rooms.join(code, "kid", null, null, an.id());
        assertThat(joined.name()).isEqualTo("An");
        assertThat(joined.avatar()).isEqualTo(an.avatar());
        assertThat(joined.avatars()).isNull();
        assertThat(joined.savings()).isEqualTo(new RoomView.Savings(an.id(), 0, ""));
        rejects("PUPIL_FIXED", () -> rooms.changeAvatar(code, "kid", "rabbit"));
        rejects("PUPIL_FIXED", () -> rooms.setOwnName(code, "kid", "Other"));
        rejects("PUPIL_TAKEN", () -> rooms.join(code, "stranger", null, null, an.id()));
        assertThat(teacher(code).seats().getFirst().taken()).isTrue();
    }

    @Test
    void starsSurviveTheRoomAndTheServerAndOnlyShoppingSpendsThem() {
        var an = child("An");
        String first = room(true, an.id());
        rooms.join(first, "kid", null, null, an.id());
        for (int i = 0; i < 25; i++) star(first);
        rooms.command(first, TEACHER, RoomService.Command.CLOSE, null, null);
        assertThat(wallet(an)).isEqualTo(25);

        pupils.saveCredits();
        open();
        var bought = pupils.saveState(an.id(), pupils.get(an.id()).revision(), look("#f2a7bd", RUG, "rug"));
        assertThat(bought.wallet()).isEqualTo(25 - RUG);
        String second = room(true, an.id());
        var view = (RoomView.Child) rooms.join(second, "kid", null, null, an.id());
        assertThat(view.avatar()).contains("f2a7bd");
        assertThat(view.savings().wallet()).isEqualTo(25 - RUG);
        star(second);
        assertThat(((RoomView.Child) rooms.snapshot(second, "kid")).savings().wallet()).isEqualTo(26 - RUG);
        pupils.saveCredits();
        open();
        assertThat(pupils.get(an.id()).wallet()).isEqualTo(26 - RUG);
        assertThat(pupils.get(an.id()).state().owned()).containsExactly("rug");
    }

    @Test
    void reopeningAQuestionNeverTakesStarsBack() {
        var an = child("An");
        String code = room(true, an.id());
        rooms.join(code, "kid", null, null, an.id());
        var open = (RoomView.Teacher) rooms.command(code, TEACHER, RoomService.Command.START, null, null);
        var deck = GameDeck.prepare(GameDeck.Mode.FARM, null);
        String answer = deck.questions().stream().filter(question -> question.prompt().equals(open.prompt())).findFirst().orElseThrow().answer();
        rooms.choose(code, "kid", open.round().roundId(), open.round().attemptId(), answer);
        if (teacher(code).room().state() == RoomView.State.ROUND_OPEN)
            rooms.command(code, TEACHER, RoomService.Command.REVEAL, open.round().roundId(), open.round().attemptId());
        int earned = wallet(an);
        assertThat(earned).isPositive();
        rooms.command(code, TEACHER, RoomService.Command.RETRY, open.round().roundId(), open.round().attemptId());
        assertThat(teacher(code).players().getFirst().rewards().sessionStars()).isEqualTo(earned);
        assertThat(wallet(an)).isEqualTo(earned);
        star(code);
        assertThat(wallet(an)).isEqualTo(earned + 1);
    }

    @Test
    void clothesChangedDuringALessonReachTheRoomAndLeavingKeepsTheSeat() {
        var an = child("An");
        String code = room(true, an.id());
        rooms.join(code, "kid", null, null, an.id());
        var player = teacher(code).players().getFirst().id();
        star(code);
        pupils.saveState(an.id(), an.revision(), look("#5b8ed6", 0));
        assertThat(((RoomView.Child) rooms.snapshot(code, "kid")).avatar()).contains("5b8ed6");
        rooms.command(code, TEACHER, RoomService.Command.KICK, null, null, player.toString());
        rooms.join(code, "other device", null, null, an.id());
        assertThat(teacher(code).players().getFirst().id()).isEqualTo(player);
        star(code);
        assertThat(wallet(an)).isEqualTo(2);
        assertThat(rooms.snapshot(code, "kid")).isInstanceOf(RoomView.Guest.class);
    }

    @Test
    void onlyTheTeacherOpensTheSpaceAndEachChildReachesOnlyTheirOwn() {
        var an = child("An");
        var bo = child("Bo");
        String code = room(false, an.id(), bo.id());
        rejects("SPACE_NO_PUPIL", () -> rooms.openSpace(code, TEACHER, true));
        rooms.join(code, "an", null, null, an.id());
        rooms.join(code, "bo", null, null, bo.id());
        rejects("SPACE_CLOSED", () -> rooms.spacePupil(code, "an", false));
        rejects("SPACE_CLOSED", () -> rooms.spacePupil(code, "an", true));
        rejects("TEACHER_ONLY", () -> rooms.openSpace(code, "an", true));

        assertThat(((RoomView.Teacher) rooms.openSpace(code, TEACHER, true)).room().spaceOpen()).isTrue();
        assertThat(((RoomView.Child) rooms.snapshot(code, "an")).room().spaceOpen()).isTrue();
        assertThat(rooms.spacePupil(code, "an", false)).isEqualTo(an.id());
        assertThat(rooms.spacePupil(code, "bo", false)).isEqualTo(bo.id());
        rejects("CHILD_ONLY", () -> rooms.spacePupil(code, "stranger", false));

        // Closing keeps a purchase that is still on its way, but nobody can come back in.
        rooms.openSpace(code, TEACHER, false);
        rejects("SPACE_CLOSED", () -> rooms.spacePupil(code, "an", false));
        assertThat(rooms.spacePupil(code, "an", true)).isEqualTo(an.id());

        rooms.openSpace(code, TEACHER, true);
        rooms.command(code, TEACHER, RoomService.Command.START, null, null);
        assertThat(teacher(code).room().spaceOpen()).isFalse();
        rejects("SPACE_CLOSED", () -> rooms.spacePupil(code, "an", false));
        rejects("INVALID_STATE", () -> rooms.openSpace(code, TEACHER, true));
    }

    @Test
    void shoppingInTheRoomReachesTheTeacherAndUndoingReturnsEveryStar() {
        var an = child("An");
        String code = room(true, an.id());
        rooms.join(code, "an", null, null, an.id());
        for (int i = 0; i < 25; i++) star(code);
        rooms.openSpace(code, TEACHER, true);
        var bought = pupils.saveState(rooms.spacePupil(code, "an", true), an.revision(), look("#7cc3a2", RUG, "rug"));
        assertThat(teacher(code).players().getFirst().savings().wallet()).isEqualTo(25 - RUG);
        rejects("PUPIL_CHANGED", () -> pupils.saveState(an.id(), an.revision(), look("#7cc3a2", RUG, "rug")));

        long quiet = teacher(code).room().revision();
        var old = bought.state();
        var painted = pupils.saveState(an.id(), bought.revision(), new Pupil.State(old.look(), old.owned(), old.rooms(),
            Map.of("bedroom", "plain"), "", Map.of(), "", old.spent()));
        assertThat(teacher(code).room().revision()).isEqualTo(quiet);

        // Stars earned meanwhile must not hide a purchase that brings the wallet back to the same number.
        for (int i = 0; i < RUG; i++) star(code);
        long before = teacher(code).room().revision();
        pupils.saveState(an.id(), painted.revision(), look("#7cc3a2", 0));
        assertThat(teacher(code).room().revision()).isGreaterThan(before);
        assertThat(wallet(an)).isEqualTo(25 + RUG);
    }

    @Test
    void teacherCanCorrectTheChoiceUntilTheChildIsInside() {
        var an = child("An");
        var bo = child("Bo");
        rejects("PUPILS_TOO_MANY", () -> room(true, an.id(), bo.id()));
        String code = room(true, an.id());
        rooms.assignPupils(code, TEACHER, List.of(bo.id()));
        rooms.join(code, "kid", null, null, bo.id());
        rejects("PUPIL_IN_ROOM", () -> rooms.assignPupils(code, TEACHER, List.of(an.id())));
        rejects("TEACHER_ONLY", () -> rooms.assignPupils(code, "kid", List.of(bo.id())));
        String open = room(false);
        assertThat(((RoomView.Guest) rooms.snapshot(open, "kid")).seats()).isNull();
        rooms.join(open, "kid", "rabbit", "Khách");
        assertThat(((RoomView.Child) rooms.snapshot(open, "kid")).savings()).isNull();
        rooms.assignPupils(open, TEACHER, List.of(an.id(), bo.id()));
        rooms.join(open, "second", null, null, an.id());
        assertThat(teacher(open).players()).hasSize(2);
    }

    @Test
    void aChildWhoTypedANameTakesTheSeatTheTeacherChoosesLater() {
        var an = child("An");
        var bo = child("Bo");
        String solo = room(true);
        rooms.join(solo, "kid", "rabbit", "Bé");
        var player = teacher(solo).players().getFirst().id();
        star(solo);
        rejects("PUPILS_TOO_MANY", () -> rooms.assignPupils(solo, TEACHER, List.of(an.id(), bo.id())));
        rooms.assignPupils(solo, TEACHER, List.of(an.id()));
        var joined = teacher(solo).players().getFirst();
        assertThat(joined.id()).isEqualTo(player);
        assertThat(joined.name()).isEqualTo("An");
        assertThat(wallet(an)).isEqualTo(1);
        star(solo);
        assertThat(wallet(an)).isEqualTo(2);
        assertThat(((RoomView.Child) rooms.snapshot(solo, "kid")).savings().wallet()).isEqualTo(2);
        rooms.openSpace(solo, TEACHER, true);
        assertThat(rooms.spacePupil(solo, "kid", false)).isEqualTo(an.id());

        String group = room(false);
        rooms.join(group, "guest", "rabbit", "Khách");
        rooms.join(group, "bo", "rabbit", "bo");
        rooms.assignPupils(group, TEACHER, List.of(an.id(), bo.id()));
        assertThat(((RoomView.Child) rooms.snapshot(group, "guest")).savings()).isNull();
        assertThat(((RoomView.Child) rooms.snapshot(group, "bo")).savings().pupilId()).isEqualTo(bo.id());
    }

    @Test
    void storeRejectsStaleOrImpossibleChanges() throws Exception {
        var an = child("An");
        pupils.credit(an.id(), RUG - 1, 1);
        rejects("PUPIL_STARS", () -> pupils.saveState(an.id(), an.revision(), look("#7cc3a2", RUG, "rug")));
        pupils.credit(an.id(), 1, 0);
        rejects("PUPIL_PRICE", () -> pupils.saveState(an.id(), an.revision(), look("#7cc3a2", 0, "rug")));
        rejects("PUPIL_PRICE", () -> pupils.saveState(an.id(), an.revision(), look("#7cc3a2", 1)));
        rejects("PUPIL_PRICE", () -> pupils.saveState(an.id(), an.revision(), look("#7cc3a2", 0, "made-up")));
        pupils.saveState(an.id(), an.revision(), look("#7cc3a2", RUG, "rug"));
        rejects("PUPIL_CHANGED", () -> pupils.saveState(an.id(), an.revision(), look("#7cc3a2", 0)));
        rejects("PUPIL_INVALID", () -> child2(new Pupil.State(Map.of("hair", "a b"), List.of(), List.of(), Map.of(), "", Map.of(), "", 0)));
        assertThat(pupils.gift(an.id()).wallet()).isOne();

        var workers = new ArrayList<Thread>();
        for (int i = 0; i < 4; i++) workers.add(Thread.ofPlatform().start(() -> {
            for (int n = 0; n < 50; n++) { pupils.credit(an.id(), 1, 0); if (n % 10 == 0) pupils.gift(an.id()); }
        }));
        for (var worker : workers) worker.join();
        pupils.saveCredits();
        pupils.invalidate();
        assertThat(wallet(an)).isEqualTo(1 + 200 + 20);
        assertThat(pupils.get(an.id()).games()).isOne();
    }

    private Pupil child2(Pupil.State state) { return pupils.create("Bo", "", "", state); }
}
