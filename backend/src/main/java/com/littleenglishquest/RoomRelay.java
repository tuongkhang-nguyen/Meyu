package com.littleenglishquest;

import static com.littleenglishquest.RoomView.RelayStage.*;
import static org.springframework.http.HttpStatus.*;

import com.littleenglishquest.RoomResults.Participant;
import com.littleenglishquest.RoomView.RelayTile;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** The shared board and roles for a room's current relay, guarded by the room lock. */
final class RoomRelay {
    private static final List<String> SLOT_IDS = List.of("left", "right");
    private final List<RelayTile> anchors;
    private final List<List<RelayTile>> placed = List.of(new ArrayList<>(), new ArrayList<>());
    private String finder;
    private String receiver;
    private int slot;
    private RelayTile carried;
    private RoomView.RelayStage stage = WAITING;

    RoomRelay(GameDeck deck) {
        anchors = deck.introCards().subList(0, 2).stream()
            .map(card -> new RelayTile(card.word(), card.picture())).toList();
    }

    void begin(int mission, Map<String, Participant> players) {
        slot = mission % anchors.size();
        carried = null;
        finder = null;
        receiver = null;
        stage = WAITING;
        if (players.size() >= 2) {
            var sessions = new ArrayList<>(players.keySet());
            finder = sessions.get(mission % sessions.size());
            receiver = sessions.get((mission + 1) % sessions.size());
            stage = FIND;
        }
    }

    boolean needsRoles(Map<String, Participant> players) {
        return stage == WAITING ? players.size() >= 2
            : !players.containsKey(finder) || !players.containsKey(receiver);
    }

    String prompt(GameDeck.Question question) {
        return stage == PLACE
            ? "Put “" + carried.word() + "” next to “" + anchors.get(slot).word() + "”."
            : question.prompt();
    }

    void handOff() {
        if (stage != READY) throw new RoomError(CONFLICT, "INVALID_STATE");
        stage = PLACE;
    }

    boolean choose(String session, String choice, GameDeck.Question question) {
        if ((session.equals(finder) && carried != null && question.answer().equals(choice)) ||
            (session.equals(receiver) && stage == PLACED && SLOT_IDS.get(slot).equals(choice))) {
            return false;
        }
        if (!canAct(session)) {
            throw new RoomError(CONFLICT, "RELAY_WAIT_TURN");
        }
        var options = stage == FIND ? question.options() : SLOT_IDS;
        if (!options.contains(Objects.toString(choice, ""))) throw new RoomError(BAD_REQUEST, "INVALID_CHOICE");
        String expected = stage == FIND ? question.answer() : SLOT_IDS.get(slot);
        if (!expected.equals(choice)) throw new RoomError(CONFLICT, "RELAY_TRY_AGAIN");
        if (stage == FIND) {
            carried = new RelayTile(question.answerWord(), question.answerPicture());
            stage = READY;
        } else {
            placed.get(slot).add(carried);
            stage = PLACED;
        }
        return true;
    }

    boolean assigned(String player) {
        return player.equals(finder) || player.equals(receiver);
    }

    boolean placementComplete() {
        return stage == PLACED;
    }

    RoomView.Relay view(Map<String, Participant> players, String session) {
        return new RoomView.Relay(stage, person(players.get(finder)), person(players.get(receiver)), canAct(session),
            stage == READY || stage == PLACE ? carried : null,
            List.of(viewSlot(0), viewSlot(1)));
    }

    private RoomView.RelaySlot viewSlot(int index) {
        return new RoomView.RelaySlot(SLOT_IDS.get(index), anchors.get(index), List.copyOf(placed.get(index)));
    }

    private boolean canAct(String session) {
        return (stage == FIND && Objects.equals(session, finder)) || (stage == PLACE && Objects.equals(session, receiver));
    }

    private static RoomView.RelayPerson person(Participant player) {
        return player == null ? null : new RoomView.RelayPerson(player.name(), player.avatar());
    }

    boolean includesImage(String id) {
        return anchors.stream().anyMatch(tile -> isUpload(tile, id)) ||
            placed.stream().flatMap(List::stream).anyMatch(tile -> isUpload(tile, id));
    }

    private static boolean isUpload(RelayTile tile, String id) {
        return tile.picture().kind() == Lesson.PictureKind.UPLOAD && tile.picture().value().equals(id);
    }
}
