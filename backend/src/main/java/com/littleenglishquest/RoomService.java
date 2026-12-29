package com.littleenglishquest;

import static com.littleenglishquest.RoomView.State.*;
import static org.springframework.http.HttpStatus.*;

import com.littleenglishquest.RoomResults.Participant;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
class RoomService {
    enum Command {
        START, REPLAY, INTRO_NEXT, INTRO_PREV, SKIP_INTRO, RETRY, REPLAY_LETTERS, MARK, INVITE_SPEAKER, FINISH_SPEAKER,
        REVEAL, LETTERS_HINT, NEXT, SKIP_ROUND, FINISH_EARLY,
        MYSTERY_OPEN, MYSTERY_RETRY, MYSTERY_CORRECT, MYSTERY_START, MYSTERY_PAUSE, MYSTERY_RESUME, MYSTERY_DISMISS,
        MYSTERY_REPLAY, MYSTERY_HINT, FIND_START, FIND_PUBLISH, FIND_REPLAY, WHEEL_REPLAY, RACE_REPLAY,
        RACE_PAUSE, RACE_RESUME, RACE_STATION, RACE_FINISH, RACE_HINT, RACE_ASSIST, STOP, KICK, CLOSE
    }
    record Changed(String code) {}
    record AdventureUpdate(UUID gameId, long revision, AdventureRace.Telemetry telemetry) {}
    record AdventureFrame(String code, Set<String> audience, AdventureUpdate update) {}
    private record LiveSocket(String session, long seen) {}
    record ReviewLesson(UUID id, String lessonName, List<Lesson.Card> cards) {}
    record GameSetup(GameDeck deck, String lessonName, boolean introduceWords, Curriculum.Selection curriculum, Integer choiceCount,
                     Integer raceQuestions, Boolean autoReveal) {
        GameSetup(GameDeck deck, String lessonName, boolean introduceWords, Curriculum.Selection curriculum, Integer choiceCount,
                  Integer raceQuestions) {
            this(deck, lessonName, introduceWords, curriculum, choiceCount, raceQuestions, null);
        }
        GameSetup(GameDeck deck, String lessonName, boolean introduceWords) {
            this(deck, lessonName, introduceWords, null, null, null);
        }
        GameSetup(GameDeck deck, String lessonName, boolean introduceWords, Curriculum.Selection curriculum, Integer choiceCount) {
            this(deck, lessonName, introduceWords, curriculum, choiceCount, null);
        }
    }
    record GameConfiguration(UUID gameId, GameDeck.Mode mode, List<Lesson.Card> cards, int choiceCount,
                             boolean introduceWords, boolean allowDefaultImages, MissingLetters.Settings letters,
                             MysteryGame.Settings mystery, FindObjects.Settings findObjects, LuckyWheel.Settings wheel,
                             Curriculum.Selection curriculum, SentenceBuilder.Kind sentenceKind, Integer raceQuestions,
                             WordRace.Settings raceSettings, Boolean autoReveal) {}
    private record CompletedGame(RoomView.FinishedGame summary, ReviewLesson review, AdventureLearning.Summary learning) {}
    private static final int LEARNING_HISTORY_LIMIT = 12;

    private static final int CAPACITY = 6;
    private static final int MAX_ACTIVE_ROOMS_PER_TEACHER = 8;
    private static final int MAX_RETAINED_ROOMS = 512;
    private static final int STAR_THRESHOLD_PERCENT = 50;
    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final Duration RETAIN_CLOSED = Duration.ofHours(2);
    private static final Duration EXTENSION = Duration.ofHours(1);
    private static final Duration MAX_EXTENSION = Duration.ofHours(2);
    // Extend before the browsers start warning at ten minutes.
    private static final Duration EXTEND_BEFORE = Duration.ofMinutes(12);
    private static final Duration RECENTLY_SEEN = Duration.ofMinutes(1);
    private static final Duration MAX_PAUSE = Duration.ofMinutes(2);
    private static final Duration PAUSE_WITHOUT_TEACHER = Duration.ofSeconds(30);
    private static final Duration SPACE_GRACE = Duration.ofSeconds(30);
    private static final List<String> AVATARS = List.of(
        "rabbit", "duck", "cow", "pig", "sheep", "chick", "horse", "goat",
        "robot", "princess", "ninja", "astronaut", "superhero", "witch", "pirate", "detective",
        "strawberry", "hamburger", "pizza", "donut", "cupcake", "icecream", "cookie", "watermelon",
        "dragon", "unicorn", "dinosaur", "phoenix", "griffin", "mermaid", "fairy", "yeti",
        "sun", "moon", "night-star", "cloud", "flower", "rainbow", "leaf", "raindrop");
    private final Map<String, Room> rooms = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();
    private final Clock clock;
    private final Duration lifetime;
    private final Duration previewTime;
    private final ApplicationEventPublisher events;
    private final PupilStore pupils;

    RoomService(Clock clock, Duration lifetime, Duration previewTime, ApplicationEventPublisher events) {
        this(clock, lifetime, previewTime, events, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    RoomService(Clock clock, @Value("${quest.room-lifetime}") Duration lifetime,
                @Value("${quest.round-preview-time}") Duration previewTime,
                ApplicationEventPublisher events, PupilStore pupils) {
        this.clock = clock;
        this.lifetime = lifetime;
        this.previewTime = previewTime;
        this.events = events;
        this.pupils = pupils;
    }

    RoomView create(String sessionId, GameDeck game) {
        return create(sessionId, game, null, null);
    }

    RoomView create(String sessionId, GameDeck game, String lessonName, String teacherName) {
        return create(sessionId, game, lessonName, teacherName, false);
    }

    RoomView create(String sessionId, GameDeck game, String lessonName, String teacherName, boolean introduceWords) {
        return create(sessionId, game, lessonName, teacherName, introduceWords, false, true, WebsiteSettings.Look.defaults());
    }

    RoomView create(String sessionId, GameDeck game, String lessonName, String teacherName,
                    boolean introduceWords, boolean ignoredAutoReview) {
        return create(sessionId, game, lessonName, teacherName, introduceWords, false, true,
            WebsiteSettings.Look.defaults());
    }

    RoomView create(String sessionId, GameDeck game, String lessonName, String teacherName,
                    boolean introduceWords, boolean oneToOne, boolean prefer3d, WebsiteSettings.Look appearance) {
        return create(sessionId, new GameSetup(game, lessonName, introduceWords), teacherName, oneToOne, prefer3d, appearance);
    }

    RoomView create(String sessionId, GameSetup game, String teacherName, boolean oneToOne, boolean prefer3d,
                    WebsiteSettings.Look appearance) {
        return create(sessionId, game, teacherName, oneToOne, prefer3d, appearance, WebsiteSettings.Sound.defaults());
    }

    RoomView create(String sessionId, GameSetup game, String teacherName, boolean oneToOne, boolean prefer3d,
                    WebsiteSettings.Look appearance, WebsiteSettings.Sound sound) {
        return create(sessionId, game, teacherName, oneToOne, prefer3d, appearance, sound, null);
    }

    synchronized RoomView create(String sessionId, GameSetup game, String teacherName, boolean oneToOne, boolean prefer3d,
                                 WebsiteSettings.Look appearance, WebsiteSettings.Sound sound, List<UUID> pupilIds) {
        requirePlayableMode(game.deck().mode());
        var chosen = choosePupils(pupilIds, oneToOne ? 1 : CAPACITY);
        if (rooms.size() >= MAX_RETAINED_ROOMS || rooms.values().stream()
                .filter(room -> room.isTeacher(sessionId)).count() >= MAX_ACTIVE_ROOMS_PER_TEACHER) {
            throw new RoomError(TOO_MANY_REQUESTS, "ROOM_CREATE_LIMIT");
        }
        String name = normalizeName(teacherName);
        Room room;
        do {
            StringBuilder code = new StringBuilder(8);
            for (int i = 0; i < 8; i++) {
                code.append(CODE_ALPHABET.charAt(random.nextInt(CODE_ALPHABET.length())));
            }
            room = new Room(code.toString(), sessionId, clock.instant().plus(lifetime), game, name,
                clock, previewTime, oneToOne ? 1 : CAPACITY, prefer3d, appearance, sound, pupils);
            chosen.forEach(room::addSeat);
        } while (rooms.putIfAbsent(room.code, room) != null);
        return snapshot(room.code, sessionId);
    }

    private List<Pupil> choosePupils(List<UUID> ids, int capacity) {
        if (ids == null || ids.isEmpty()) return List.of();
        if (pupils == null || ids.stream().anyMatch(Objects::isNull)) throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
        var distinct = ids.stream().distinct().toList();
        if (distinct.size() > capacity) throw new RoomError(CONFLICT, "PUPILS_TOO_MANY");
        return distinct.stream().map(pupils::get).toList();
    }

    /** Lets the teacher correct the choice at any time. A child who already joined keeps the seat. */
    RoomView assignPupils(String code, String sessionId, List<UUID> pupilIds) {
        int capacity = access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            return room.capacity;
        });
        var chosen = choosePupils(pupilIds, capacity);
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            var ids = chosen.stream().map(Pupil::id).toList();
            if (room.seats.values().stream().anyMatch(seat -> room.isTaken(seat) && !ids.contains(seat.pupil)))
                throw new RoomError(CONFLICT, "PUPIL_IN_ROOM");
            var guests = new LinkedHashMap<UUID, String>();
            for (var pupil : chosen) {
                var seat = room.seats.get(pupil.id());
                if (seat != null && room.isTaken(seat)) continue;
                String guest = room.guestFor(pupil, guests.values());
                if (guest != null) guests.put(pupil.id(), guest);
            }
            long others = room.players.keySet().stream()
                .filter(player -> room.seatOf(player) == null && !guests.containsValue(player)).count();
            if (ids.size() + others > capacity) throw new RoomError(CONFLICT, "PUPILS_TOO_MANY");
            if (guests.isEmpty() && List.copyOf(room.seats.keySet()).equals(ids)) return room.view(sessionId);
            var previous = new LinkedHashMap<>(room.seats);
            room.seats.clear();
            for (var pupil : chosen) {
                var seat = previous.get(pupil.id());
                if (seat == null) room.addSeat(pupil);
                else room.seats.put(pupil.id(), seat);
            }
            guests.forEach((pupil, player) -> room.seatGuest(room.seats.get(pupil), player));
            room.revision++;
            return room.view(sessionId);
        });
    }

    /** The teacher changed a child's name or clothes in the child's space. */
    @org.springframework.context.event.EventListener
    void pupilChanged(PupilStore.Changed event) {
        var pupil = event.pupil();
        for (var candidate : rooms.values()) {
            access(candidate, room -> {
                var seat = room.seats.get(pupil.id());
                if (seat == null || room.state == CLOSED) return null;
                // Painting a wall or petting a cat changes nothing in the classroom, so nobody needs a new view.
                var shown = List.<Object>of(pupil.name(), pupil.avatar(), pupil.wallet(), pupil.state().wish());
                if (shown.equals(seat.shown)) return null;
                seat.shown = shown;
                boolean renamed = !seat.name.equals(pupil.name());
                seat.name = pupil.name();
                seat.avatar = pupil.avatar();
                if (room.isTaken(seat)) {
                    var player = room.players.get(seat.player);
                    room.rememberPlayer(seat.player, seat.avatar, renamed ? seat.name : player.name(), player.joinedAt());
                }
                room.revision++;
                return null;
            });
        }
    }

    /** Only the teacher opens the children's spaces, and only between games. Starting a game closes them. */
    RoomView openSpace(String code, String sessionId, boolean open) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            if (open == room.spaceOpen()) return room.view(sessionId);
            if (open) {
                room.requireState(LOBBY, FINISHED);
                if (room.seats.values().stream().noneMatch(room::isTaken)) throw new RoomError(CONFLICT, "SPACE_NO_PUPIL");
                room.spaceOpen = true;
            } else room.closeSpace();
            room.revision++;
            return room.view(sessionId);
        });
    }

    /** The child this browser may shop for. finishing: also accept what the child chose just before the teacher closed the space. */
    UUID spacePupil(String code, String sessionId, boolean finishing) {
        return access(code, room -> {
            room.requireActive();
            var seat = room.seatOf(room.requireChildKey(sessionId));
            boolean late = finishing && room.spaceClosedAt != null && clock.instant().isBefore(room.spaceClosedAt.plus(SPACE_GRACE));
            if (seat == null || !room.spaceOpen() && !late) throw new RoomError(CONFLICT, "SPACE_CLOSED");
            return seat.pupil;
        });
    }

    /** p child, a milliseconds since the child last touched the screen, f where they are. */
    record ChildPlace(UUID p, long a, RoomSockets.Place f) {}
    record PlaceUpdate(String teacher, ChildPlace place) {}

    /** The child moved around their own space. Null when there is nothing to tell the teacher. */
    PlaceUpdate childPlace(String code, String sessionId, RoomSockets.Place place) {
        return access(code, room -> {
            room.requireActive();
            var seat = room.seatOf(room.requireChildKey(sessionId));
            if (seat == null || !room.spaceOpen()) return null;
            if (seat.place == null || Boolean.TRUE.equals(seat.place.o()) || Boolean.TRUE.equals(place.q())) seat.touchedAt = clock.millis();
            seat.place = place;
            return new PlaceUpdate(room.teacher, room.childPlace(seat));
        });
    }

    /** Every child's last known place, for a teacher whose page has just connected. */
    List<ChildPlace> childPlaces(String code, String sessionId) {
        return access(code, room -> !room.isTeacher(sessionId) || !room.spaceOpen() ? List.of()
            : room.seats.values().stream().filter(seat -> seat.place != null && room.isTaken(seat)).map(room::childPlace).toList());
    }

    RoomView snapshot(String code, String sessionId) {
        return access(code, room -> {
            room.seen(sessionId);
            return room.view(sessionId);
        });
    }

    Set<String> pointerAudience(String code, String sessionId, RoomSockets.Pointer pointer) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            room.requireGame(pointer.g());
            if (!room.state.name().equals(pointer.r())) return Set.of();
            if (room.spaceOpen()) return room.spacePointerAudience(pointer.s(), pointer.t());
            if (!room.acceptsPointer(pointer.s(), pointer.t())) return Set.of();
            return room.playerKeys.entrySet().stream().filter(entry -> room.players.containsKey(entry.getValue()))
                .map(Map.Entry::getKey).collect(java.util.stream.Collectors.toUnmodifiableSet());
        });
    }

    RoomView heartbeat(String code, String sessionId) {
        return heartbeat(code, sessionId, false);
    }

    void socketPresence(String code, String sessionId, String socket, boolean connected) {
        var room = rooms.get(code);
        if (room == null) return;
        synchronized (room) {
            if (room.state == CLOSED) return;
            if (connected) room.sockets.put(socket, new LiveSocket(sessionId, clock.millis()));
            else room.sockets.remove(socket);
        }
    }

    void steerAdventure(String code, String sessionId, String socket, UUID run, int leg, int lane) {
        access(code, room -> {
            room.requireActive();
            var player = room.players.get(room.requireChildKey(sessionId));
            var link = room.sockets.get(socket);
            if (room.adventure != null && room.adventure.run().equals(run) && player.id().equals(room.racePupil)
                    && room.adventure.completedStations() == leg
                    && link != null && link.session().equals(sessionId) && room.pauseExpiresAt == null) {
                long now = clock.millis();
                room.sockets.put(socket, new LiveSocket(sessionId, now));
                room.adventure.steer(lane);
            }
            return null;
        });
    }

    RoomView heartbeat(String code, String sessionId, boolean teacherOnly) {
        return access(code, room -> {
            if (teacherOnly) room.requireTeacher(sessionId);
            if (room.pauseExpiresAt != null && room.isTeacher(sessionId)) room.teacherSeenAt = clock.instant();
            room.seen(sessionId);
            return room.view(sessionId);
        });
    }

    RoomView setTeacherSpeaking(String code, String sessionId, boolean speaking, UUID stepId, long pauseVersion) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            if (!room.canPause()) throw new RoomError(CONFLICT, "INVALID_STATE");
            UUID currentStep = room.state == INTRO ? room.introStepId : room.attemptId;
            if (!currentStep.equals(stepId)) throw new RoomError(CONFLICT, "STALE_ATTEMPT");
            if (speaking == (room.pauseExpiresAt != null)) return room.view(sessionId);
            if (room.pauseVersion != pauseVersion) throw new RoomError(CONFLICT, "STALE_PAUSE");
            if (speaking) {
                room.teacherSeenAt = clock.instant();
                room.pauseExpiresAt = room.teacherSeenAt.plus(MAX_PAUSE);
                room.pauseVersion++;
            } else {
                room.clearPause();
                room.revealWhenComplete();
            }
            room.revision++;
            return room.view(sessionId);
        });
    }

    RoomView extend(String code, String sessionId, Instant expectedExpiry) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            if (expectedExpiry == null) throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
            if (!room.expiresAt.equals(expectedExpiry)) return room.view(sessionId);
            if (!room.canExtend()) throw new RoomError(CONFLICT, "ROOM_EXTENSION_LIMIT");
            room.extend();
            return room.view(sessionId);
        });
    }

    void requireRoundImage(String code, String sessionId, UUID imageId) {
        access(code, room -> {
            room.requireActive();
            String playerKey = room.playerKeys.get(sessionId);
            boolean child = room.players.containsKey(playerKey);
            boolean allowed = room.state == FINISHED
                ? child && room.includesMissedImage(playerKey, imageId.toString())
                    || room.isTeacher(sessionId) && room.players.keySet().stream()
                        .anyMatch(player -> room.includesMissedImage(player, imageId.toString()))
                : (room.isTeacher(sessionId) || child) && room.includesImage(imageId.toString());
            if (!allowed) {
                throw new RoomError(NOT_FOUND, "IMAGE_NOT_FOUND");
            }
            return null;
        });
    }

    String raceListeningWord(String code, String sessionId, UUID gameId, UUID attemptId) {
        return access(code, room -> {
            room.requireActive();
            room.requireGame(gameId);
            if (!room.players.containsKey(room.playerKeys.get(sessionId))
                || room.mode != GameDeck.Mode.WORD_RACE || room.state != ROUND_OPEN && room.state != ROUND_REVEALED
                || room.adventure != null && !room.adventure.inStation()
                || !Objects.equals(room.attemptId, attemptId) || room.raceType() != WordRace.Type.LISTEN_PICTURE) {
                throw new RoomError(NOT_FOUND, "RACE_AUDIO_UNAVAILABLE");
            }
            return room.question().answerWord();
        });
    }

    void requireObjectImage(String code, String sessionId, String asset) {
        access(code, room -> {
            room.requireActive();
            boolean member = room.isTeacher(sessionId) || room.players.containsKey(room.playerKeys.get(sessionId));
            if (!member || room.findRound == null || room.state == FINISHED
                || room.findRound.question.scene().objects().stream().noneMatch(object -> asset.equals(object.asset()))) {
                throw new RoomError(NOT_FOUND, "IMAGE_NOT_FOUND");
            }
            return null;
        });
    }

    List<RoomView.Screen> screens(String code, String sessionId) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            long now = clock.millis();
            return room.players.entrySet().stream().map(player ->
                room.screens.view(player.getKey(), player.getValue().id(), now)).toList();
        });
    }

    RoomView.ScreenPreview screen(String code, String sessionId, UUID playerId) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            String player = room.keyForPlayer(playerId.toString());
            return new RoomView.ScreenPreview(room.screens.view(player, playerId, clock.millis()),
                (RoomView.Child) room.view(room.sessionForKey(player)));
        });
    }

    void updateScreen(String code, String sessionId, UUID gameId, Boolean visible) {
        access(code, room -> {
            room.requireActive();
            String player = room.requireChildKey(sessionId);
            room.requireGame(gameId);
            if (visible == null) {
                throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
            }
            room.screens.update(player, clock.millis(), visible);
            return null;
        });
    }

    RoomView join(String code, String sessionId, String avatar, String name) {
        return join(code, sessionId, avatar, name, null);
    }

    RoomView join(String code, String sessionId, String avatar, String name, UUID pupil) {
        return access(code, room -> {
            room.requireActive();
            if (room.isTeacher(sessionId)) {
                throw new RoomError(FORBIDDEN, "TEACHER_SESSION");
            }
            if (room.players.containsKey(room.playerKeys.get(sessionId))) {
                return room.view(sessionId);
            }
            room.requireState(LOBBY, INTRO, ROUND_OPEN, ROUND_REVEALED);
            if (room.mode == GameDeck.Mode.WORD_RACE && (!room.players.isEmpty() || room.state != LOBBY))
                throw new RoomError(CONFLICT, "RACE_SOLO_ONLY");
            var seat = pupil == null ? null : room.seats.get(pupil);
            if (seat == null && (pupil != null || !room.seats.isEmpty())) throw new RoomError(CONFLICT, "PUPIL_NOT_IN_ROOM");
            if (seat != null && room.isTaken(seat)) throw new RoomError(CONFLICT, "PUPIL_TAKEN");
            if (room.players.size() >= room.capacity) {
                throw new RoomError(CONFLICT, "ROOM_FULL");
            }
            String player;
            if (seat != null) {
                player = room.takeSeat(seat, sessionId);
            } else {
                room.requireAvatar(avatar);
                String displayName = requirePlayerName(name);
                player = room.playerKeys.computeIfAbsent(sessionId, unused -> UUID.randomUUID().toString());
                room.rememberPlayer(player, avatar, displayName, clock.instant());
            }
            room.clearDesk();
            room.removedPlayers.remove(sessionId);
            room.refreshWheelPupil();
            room.revision++;
            return room.view(sessionId);
        });
    }

    RoomView.RejoinCode issueRejoinCode(String code, String sessionId, UUID playerId) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            return room.rejoinCodes.issue(room.keyForPlayer(playerId.toString()), clock.instant(), room.expiresAt, random);
        });
    }

    RoomView rejoin(String code, String sessionId, String rejoinCode) {
        return rejoin(code, sessionId, "local", rejoinCode);
    }

    RoomView rejoin(String code, String sessionId, String source, String rejoinCode) {
        return access(code, room -> {
            room.requireActive();
            if (room.isTeacher(sessionId)) throw new RoomError(FORBIDDEN, "TEACHER_SESSION");
            if (room.players.containsKey(room.playerKeys.get(sessionId))) {
                throw new RoomError(CONFLICT, "REJOIN_ALREADY_JOINED");
            }
            String player = room.rejoinCodes.redeem(rejoinCode, sessionId, source, clock.instant());
            String previousSession = room.sessionForKey(player);
            room.playerKeys.remove(previousSession);
            room.removedPlayers.add(previousSession);
            room.playerKeys.put(sessionId, player);
            room.removedPlayers.remove(sessionId);
            room.screens.remove(player);
            room.revision++;
            return room.view(sessionId);
        });
    }

    RoomView changeAvatar(String code, String sessionId, String avatar) {
        return access(code, room -> {
            room.requireActive();
            String playerKey = room.requireChildKey(sessionId);
            Participant player = room.players.get(playerKey);
            room.requireState(LOBBY);
            if (room.seatOf(playerKey) != null) throw new RoomError(CONFLICT, "PUPIL_FIXED");
            if (!player.avatar().equals(avatar)) {
                room.requireAvatar(avatar);
                room.rememberPlayer(playerKey, avatar, player.name(), player.joinedAt());
                room.revision++;
            }
            return room.view(sessionId);
        });
    }

    RoomView rename(String code, String sessionId, String player, String name) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            room.requireState(LOBBY, INTRO, ROUND_OPEN, ROUND_REVEALED);
            room.renamePlayer(room.keyForPlayer(player), name);
            return room.view(sessionId);
        });
    }

    RoomView setOwnName(String code, String sessionId, String name) {
        return access(code, room -> {
            room.requireActive();
            String player = room.requireChildKey(sessionId);
            room.requireState(LOBBY);
            if (room.seatOf(player) != null) throw new RoomError(CONFLICT, "PUPIL_FIXED");
            room.renamePlayer(player, name);
            return room.view(sessionId);
        });
    }

    RoomView setReadingPrompt(String code, String sessionId, boolean visible) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            room.requireState(LOBBY, INTRO, ROUND_OPEN, ROUND_REVEALED);
            if (room.showReadingPrompt != visible) {
                room.showReadingPrompt = visible;
                room.revision++;
            }
            return room.view(sessionId);
        });
    }

    GameConfiguration gameConfiguration(String code, String sessionId) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            room.requireState(LOBBY, FINISHED);
            var deck = room.game;
            return new GameConfiguration(room.gameId, deck.mode(), deck.sourceCards(),
                room.configuredChoiceCount == null ? deck.questions().getFirst().options().size() : room.configuredChoiceCount,
                room.introduceWords, deck.allowDefaultImages(),
                deck.lettersSettings(), deck.mysterySettings(), deck.findSettings(), deck.wheelSettings(), room.curriculum,
                deck.mode() == GameDeck.Mode.SENTENCE_FRAME ? SentenceBuilder.ordered(deck.questions().getFirst().options())
                    ? SentenceBuilder.Kind.ORDER : SentenceBuilder.Kind.FILL : null,
                deck.mode() == GameDeck.Mode.WORD_RACE ? room.raceQuestionLimit : null,
                deck.racePool() != null ? deck.racePool().settings() : deck.mode() == GameDeck.Mode.WORD_RACE
                    ? WordRace.PICTURE_ONLY : null, room.autoReveal);
        });
    }

    VocabularyClassification.Summary gameClassification(String code, String sessionId) {
        var current = access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            room.requireState(LOBBY, FINISHED);
            return new GameSetup(room.game, room.lessonName, room.introduceWords, room.curriculum, room.configuredChoiceCount, room.raceQuestionLimit, room.autoReveal);
        });
        var prepared = current.deck().vocabulary();
        if (prepared != null && prepared.summary() != null) return prepared.summary();
        var input = prepared == null
            ? VocabularyClassification.lesson(new Lesson.Draft(current.lessonName(), "", current.deck().sourceCards()))
            : prepared.input();
        return VocabularyClassification.classify(input);
    }

    GameSetup gameSource(String code, String sessionId, UUID gameId) {
        return gameSource(code, sessionId, gameId, false);
    }

    private GameSetup gameSource(String code, String sessionId, UUID gameId, boolean unitOnly) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            if (unitOnly) room.requireState(LOBBY);
            else room.requireState(LOBBY, FINISHED);
            room.requireGame(gameId);
            return new GameSetup(room.game, room.lessonName, room.introduceWords, room.curriculum, room.configuredChoiceCount, room.raceQuestionLimit, room.autoReveal);
        });
    }

    RoomView changeGame(String code, String sessionId, UUID gameId, Function<GameSetup, GameSetup> setup) {
        return changeGame(code, sessionId, gameId, false, setup);
    }

    RoomView changeGame(String code, String sessionId, UUID gameId, boolean unitOnly, Function<GameSetup, GameSetup> setup) {
        GameSetup current = gameSource(code, sessionId, gameId, unitOnly);
        GameSetup next = setup.apply(current);
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            if (unitOnly) room.requireState(LOBBY);
            else room.requireState(LOBBY, FINISHED);
            room.requireGame(gameId);
            requirePlayableMode(next.deck().mode());
            room.prepareGame(next);
            room.revision++;
            return room.view(sessionId);
        });
    }

    private static String requirePlayerName(String name) {
        if (name == null || name.codePoints().allMatch(RoomService::isBlankNameCharacter)) {
            throw new RoomError(BAD_REQUEST, "PLAYER_NAME_REQUIRED");
        }
        return normalizeName(name);
    }

    private static boolean isBlankNameCharacter(int cp) {
        return Character.isSpaceChar(cp) || Character.isWhitespace(cp) || Character.getType(cp) == Character.FORMAT;
    }

    static String normalizeName(String name) {
        if (name == null) {
            return null;
        }
        String displayName = name.strip();
        if (displayName.length() > 32 ||
            displayName.codePoints().allMatch(RoomService::isBlankNameCharacter) ||
            displayName.codePoints().anyMatch(cp -> Character.isISOControl(cp) || cp == 0x2028 || cp == 0x2029)) {
            throw new RoomError(BAD_REQUEST, "INVALID_DISPLAY_NAME");
        }
        return displayName;
    }

    RoomView command(String code, String sessionId, Command command, String roundId, UUID attemptId) {
        return command(code, sessionId, command, roundId, attemptId, null);
    }

    RoomView command(String code, String sessionId, Command command, String roundId, UUID attemptId, String avatar) {
        return command(code, sessionId, command, roundId, attemptId, avatar, null);
    }

    RoomView command(String code, String sessionId, Command command, String roundId, UUID attemptId, String player, Boolean ok) {
        return command(code, sessionId, command, roundId, attemptId, player, ok, null);
    }

    RoomView command(String code, String sessionId, Command command, String roundId, UUID attemptId, String player,
                     Boolean ok, UUID gameId) {
        return command(code, sessionId, command, roundId, attemptId, player, ok, gameId, null, null, null);
    }

    RoomView command(String code, String sessionId, Command command, String roundId, UUID attemptId, String player,
                     Boolean ok, UUID gameId, Integer tile, Integer openedCount, Long mysteryVersion) {
        return command(code, sessionId, command, roundId, attemptId, player, ok, gameId, tile, openedCount, mysteryVersion, null, false);
    }

    RoomView command(String code, String sessionId, Command command, String roundId, UUID attemptId, String player,
                     Boolean ok, UUID gameId, Integer tile, Integer openedCount, Long mysteryVersion,
                     Map<UUID, Integer> findAttempts, boolean discardFind) {
        return access(code, room -> {
            if (command == Command.CLOSE && room.state == CLOSED && sessionId != null && sessionId.equals(room.closedBy)) {
                if (gameId != null) room.requireGame(gameId);
                return room.view(sessionId);
            }
            room.requireActive();
            room.requireTeacher(sessionId);
            if (command == Command.STOP && room.state == LOBBY && gameId != null && gameId.equals(room.stoppedGameId)) {
                return room.view(sessionId);
            }
            if (gameId != null) room.requireGame(gameId);
            switch (command) {
                case START, REPLAY -> {
                    room.requireState(command == Command.REPLAY ? FINISHED : LOBBY);
                    if (command == Command.REPLAY) room.requireGame(gameId);
                    requirePlayableMode(room.mode);
                    if (room.players.isEmpty()) {
                        throw new RoomError(CONFLICT, "NO_PLAYERS");
                    }
                    room.closeSpace();
                    if (command == Command.REPLAY) {
                        room.prepareGame(new GameSetup(room.game, room.lessonName, room.introduceWords, room.curriculum,
                            room.configuredChoiceCount, room.raceQuestionLimit, room.autoReveal));
                    }
                    if (room.introduceWords) {
                        if (room.adventure != null) room.startAdventureLearning();
                        room.showIntro(0);
                    } else {
                        room.startGame();
                    }
                }
                case INTRO_NEXT, INTRO_PREV, SKIP_INTRO -> {
                    room.requireState(INTRO);
                    if (attemptId != null && !room.introStepId.equals(attemptId)) {
                        throw new RoomError(CONFLICT, "STALE_ATTEMPT");
                    }
                    int next = room.introIndex + (command == Command.INTRO_PREV ? -1 : 1);
                    if (command == Command.SKIP_INTRO || next == room.game.introCards().size()) {
                        room.startGame();
                    } else if (next < 0) {
                        throw new RoomError(CONFLICT, "INVALID_STATE");
                    } else {
                        room.showIntro(next);
                    }
                }
                case RETRY -> {
                    if (room.adventure != null) {
                        room.requireGame(gameId);
                        room.requireAdventureStation(roundId, attemptId, ROUND_OPEN);
                        if (room.currentReview != null || room.choices.isEmpty() || room.choices.containsValue(room.question().answer()))
                            throw new RoomError(CONFLICT, "INVALID_STATE");
                        room.open(room.questionIndex);
                        break;
                    }
                    room.requireStandardRound();
                    if (room.mode == GameDeck.Mode.GUESS_PICTURE || room.mode == GameDeck.Mode.WORD_RACE || room.findRound != null)
                        throw new RoomError(CONFLICT, "INVALID_STATE");
                    room.requireState(ROUND_OPEN, ROUND_REVEALED);
                    room.requireAttempt(roundId, attemptId);
                    room.rewards.reopen(room.questionIndex);
                    room.open(room.questionIndex);
                }
                case REPLAY_LETTERS -> {
                    room.requireGame(gameId);
                    room.requireState(FINISHED);
                    if (room.mode != GameDeck.Mode.MISSING_LETTERS) throw new RoomError(CONFLICT, "INVALID_STATE");
                    if (room.players.isEmpty()) throw new RoomError(CONFLICT, "NO_PLAYERS");
                    var deck = GameDeck.missingLetters(room.game.introCards(), room.game.lettersSettings())
                        .withSourceCards(room.game.sourceCards()).withDefaultImages(room.game.allowDefaultImages())
                        .withVocabulary(room.game.vocabulary());
                    room.prepareGame(new GameSetup(deck, room.lessonName, room.introduceWords, room.curriculum, room.configuredChoiceCount, null, room.autoReveal));
                    room.open(0);
                }
                case MYSTERY_REPLAY, FIND_REPLAY, WHEEL_REPLAY, RACE_REPLAY -> {
                    room.requireGame(gameId);
                    room.requireState(FINISHED);
                    var required = switch (command) {
                        case FIND_REPLAY -> GameDeck.Mode.FIND_OBJECTS;
                        case WHEEL_REPLAY -> GameDeck.Mode.LUCKY_WHEEL;
                        case RACE_REPLAY -> GameDeck.Mode.WORD_RACE;
                        default -> GameDeck.Mode.GUESS_PICTURE;
                    };
                    if (room.mode != required) throw new RoomError(CONFLICT, "INVALID_STATE");
                    if (room.players.isEmpty()) throw new RoomError(CONFLICT, "NO_PLAYERS");
                    room.prepareGame(new GameSetup(room.game, room.lessonName, false, room.curriculum, room.configuredChoiceCount, room.raceQuestionLimit, room.autoReveal));
                    room.startGame();
                }
                case RACE_PAUSE, RACE_RESUME, RACE_STATION, RACE_FINISH, RACE_HINT, RACE_ASSIST -> {
                    room.requireGame(gameId);
                    if (!room.adventureCommand(command, roundId, attemptId)) return room.view(sessionId);
                }
                case FIND_PUBLISH -> {
                    room.requireGame(gameId);
                    room.requireAttempt(roundId, attemptId);
                    if (!room.publishFind(findAttempts)) return room.view(sessionId);
                }
                case FIND_START -> {
                    room.requireGame(gameId);
                    room.requireAttempt(roundId, attemptId);
                    room.requireState(ROUND_OPEN);
                    if (room.findRound == null) throw new RoomError(CONFLICT, "INVALID_STATE");
                    if (room.findRound.phase != FindObjects.Phase.READY) return room.view(sessionId);
                    room.findRound.phase = FindObjects.Phase.RUNNING;
                }
                case MARK -> {
                    room.requireSpeakingRound(roundId, attemptId);
                    if (ok == null) throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
                    String target = room.keyForPlayer(player);
                    String mark = ok ? GameDeck.SPEAKING_SUCCESS : "spoken-try";
                    if (mark.equals(room.choices.put(target, mark))) return room.view(sessionId);
                    room.rewards.reopen(room.questionIndex, room.players.get(target).id());
                    room.rewardPlayer(target, ok ? RoomRewards.Outcome.CORRECT : RoomRewards.Outcome.INCORRECT);
                    room.results.participate(target, room.questionIndex + 1);
                }
                case INVITE_SPEAKER, FINISH_SPEAKER -> {
                    room.requireSpeakingRound(roundId, attemptId);
                    String target = room.keyForPlayer(player);
                    boolean alreadyInvited = target.equals(room.invitedSpeaker);
                    if (command == Command.INVITE_SPEAKER) {
                        if (alreadyInvited) return room.view(sessionId);
                        room.invitedSpeaker = target;
                    } else {
                        if (!alreadyInvited) return room.view(sessionId);
                        room.invitedSpeaker = null;
                    }
                }
                case REVEAL -> {
                    room.requireStandardRound();
                    room.requireState(ROUND_OPEN, ROUND_REVEALED);
                    room.requireAttempt(roundId, attemptId);
                    if (room.state == ROUND_REVEALED) {
                        return room.view(sessionId);
                    }
                    if (room.mode == GameDeck.Mode.WORD_RACE) {
                        room.requireGame(gameId);
                        if (room.adventure != null) room.requireAdventureStation(roundId, attemptId, ROUND_OPEN);
                        room.requireChoiceWindow();
                    }
                    if (room.mystery != null && room.mystery.phase(clock.millis()) == MysteryGame.Phase.READY) return room.view(sessionId);
                    if (room.mystery != null && room.mystery.settings.auto() && !Objects.equals(mysteryVersion, room.mystery.version)) {
                        return room.view(sessionId);
                    }
                    if (room.findRound != null) {
                        room.requireGame(gameId);
                        if (room.findRound.phase != FindObjects.Phase.RUNNING) return room.view(sessionId);
                        room.requireFindDiscard(discardFind);
                        room.findRound.progress.values().removeIf(FindObjects.Progress::awaiting);
                        room.findRound.phase = FindObjects.Phase.RESOLVED;
                        room.players.keySet().stream().filter(playerKey -> !room.choices.containsKey(playerKey))
                            .forEach(room.results::recordFindReveal);
                    }
                    if (room.mystery != null && room.mystery.pendingOption != null) {
                        room.evaluateMysteryChoice(room.mystery.pendingOption);
                        break;
                    }
                    room.reveal(false);
                }
                case MYSTERY_OPEN, MYSTERY_RETRY, MYSTERY_CORRECT, MYSTERY_START, MYSTERY_PAUSE, MYSTERY_RESUME, MYSTERY_DISMISS, MYSTERY_HINT -> {
                    if (room.mode != GameDeck.Mode.GUESS_PICTURE) throw new RoomError(CONFLICT, "INVALID_STATE");
                    room.requireAttempt(roundId, attemptId);
                    if (room.state == ROUND_REVEALED) return room.view(sessionId);
                    room.requireState(ROUND_OPEN);
                    if (room.mystery.pendingOption != null || !room.mysteryCommand(command, tile, openedCount, mysteryVersion, player))
                        return room.view(sessionId);
                }
                case LETTERS_HINT -> {
                    room.requireState(ROUND_OPEN);
                    room.requireAttempt(roundId, attemptId);
                    if (room.mode != GameDeck.Mode.MISSING_LETTERS) throw new RoomError(CONFLICT, "INVALID_STATE");
                    if (room.lettersHint) return room.view(sessionId);
                    room.lettersHint = true;
                }
                case NEXT, SKIP_ROUND -> {
                    if (room.mode == GameDeck.Mode.WORD_RACE) {
                        room.requireGame(gameId);
                        if (room.currentReview != null) {
                            room.requireAdventureStation(roundId, attemptId, command == Command.NEXT
                                ? new RoomView.State[]{ROUND_REVEALED} : new RoomView.State[]{ROUND_OPEN, ROUND_REVEALED});
                            room.finishAdventureReview();
                            break;
                        }
                        if (command == Command.SKIP_ROUND) throw new RoomError(CONFLICT, "INVALID_STATE");
                        if (room.adventure != null) {
                            room.requireAdventureStation(roundId, attemptId, ROUND_REVEALED);
                            if (!room.roundPassed) throw new RoomError(CONFLICT, "INVALID_STATE");
                            room.completeAdventureQuestion();
                            break;
                        }
                    }
                    if (command == Command.SKIP_ROUND && (room.mode == GameDeck.Mode.GUESS_PICTURE || room.wheel != null)) {
                        throw new RoomError(CONFLICT, "INVALID_STATE");
                    }
                    boolean findComplete = command == Command.NEXT && room.state == ROUND_OPEN
                        && room.findRound != null && room.findRound.phase == FindObjects.Phase.RUNNING
                        && !room.players.isEmpty() && room.players.keySet().stream().allMatch(room.choices::containsKey);
                    if (command == Command.NEXT && !findComplete) {
                        room.requireState(ROUND_REVEALED);
                    } else {
                        room.requireState(ROUND_OPEN, ROUND_REVEALED);
                    }
                    room.requireAttempt(roundId, attemptId);
                    if (room.wheel != null) room.requireGame(gameId);
                    if (room.findRound != null) {
                        room.requireGame(gameId);
                        room.requireFindDiscard(discardFind);
                    }
                    if (findComplete) room.reveal(false);
                    room.settleRound();
                    room.advance();
                }
                case FINISH_EARLY -> {
                    room.requireGame(gameId);
                    requirePlayableMode(room.mode);
                    if (room.state == FINISHED) return room.view(sessionId);
                    room.requireState(INTRO, ROUND_OPEN, ROUND_REVEALED);
                    if (room.adventure != null && room.state != INTRO) room.finishAdventure();
                    else room.finishEarly();
                }
                case STOP -> {
                    room.requireGame(gameId);
                    room.requireState(INTRO, ROUND_OPEN, ROUND_REVEALED, FINISHED);
                    room.clearPause();
                    room.archiveCancelledAdventure();
                    if (room.state == ROUND_REVEALED) room.settleRound();
                    room.prepareGame(new GameSetup(room.game, room.lessonName, room.introduceWords, room.curriculum, room.configuredChoiceCount, room.raceQuestionLimit, room.autoReveal));
                    room.stoppedGameId = gameId;
                }
                case KICK -> {
                    room.requireState(LOBBY, INTRO, ROUND_OPEN, ROUND_REVEALED);
                    String target = room.keyForPlayer(player);
                    room.players.remove(target);
                    room.screens.remove(target);
                    room.choices.remove(target);
                    if (room.findRound != null) room.findRound.progress.remove(target);
                    room.letterProgress.remove(target);
                    room.spokenReady.remove(target);
                    room.clearDesk();
                    if (target.equals(room.invitedSpeaker)) room.invitedSpeaker = null;
                    room.rejoinCodes.remove(target);
                    room.removedPlayers.add(room.sessionForKey(target));
                    room.refreshWheelPupil();
                    if (room.state == ROUND_OPEN && room.mystery != null && target.equals(room.mystery.buzzer)) {
                        room.mystery.resume(clock.millis(), false);
                    }
                    room.revealWhenComplete();
                }
                case CLOSE -> {
                    room.closedBy = sessionId;
                    room.end("ROOM_CLOSED", clock.instant());
                }
            }
            if (command != Command.CLOSE) {
                room.revision++;
            }
            return room.view(sessionId);
        });
    }

    private static void requirePlayableMode(GameDeck.Mode mode) {
        if (mode == GameDeck.Mode.SAY_IT) {
            throw new RoomError(CONFLICT, "GAME_RETIRED");
        }
    }

    RoomView reward(String code, String sessionId, UUID pupil, UUID request) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            if (pupil == null || request == null) throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
            room.keyForPlayer(pupil.toString());
            if (room.rewards.give(pupil, request)) room.revision++;
            return room.view(sessionId);
        });
    }

    RoomView wheel(String code, String sessionId, UUID gameId, String roundId, UUID attemptId,
                   LuckyWheel.Action action, UUID playerId, LuckyWheel.Mark mark, UUID controlId) {
        return access(code, room -> {
            room.requireActive();
            boolean teacher = room.isTeacher(sessionId);
            UUID pupil = teacher ? null : room.players.get(room.requireChildKey(sessionId)).id();
            room.requireGame(gameId);
            room.requireState(ROUND_OPEN, ROUND_REVEALED);
            room.requireAttempt(roundId, attemptId);
            var wheel = room.wheel;
            if (wheel == null || action == null) throw new RoomError(CONFLICT, "INVALID_STATE");
            if (action != LuckyWheel.Action.SPIN) room.requireTeacher(sessionId);
            long now = clock.millis();
            switch (action) {
                case ASSIGN -> {
                    var next = room.players.get(room.keyForPlayer(Objects.toString(playerId, "")));
                    if (wheel.phase(now) != LuckyWheel.Phase.READY) throw new RoomError(CONFLICT, "INVALID_STATE");
                    wheel.requireControl(controlId);
                    if (wheel.pupil != null && wheel.pupil.id().equals(next.id())) return room.view(sessionId);
                    wheel.assign(room.wheelPerson(next));
                }
                case UNLOCK_SPIN, LOCK_SPIN -> {
                    if (wheel.pupil == null || !wheel.pupil.id().equals(playerId)) throw new RoomError(CONFLICT, "STALE_ATTEMPT");
                    wheel.requireControl(controlId);
                    if (!wheel.setPupilSpinUnlocked(action == LuckyWheel.Action.UNLOCK_SPIN, now)) return room.view(sessionId);
                }
                case SPIN -> {
                    if (wheel.phase(now) != LuckyWheel.Phase.READY) throw new RoomError(CONFLICT, "INVALID_STATE");
                    if (teacher && wheel.pupil == null) throw new RoomError(CONFLICT, "WHEEL_PICK_PUPIL");
                    if (!wheel.canSpin(teacher, pupil)) throw new RoomError(FORBIDDEN, "WHEEL_SPIN_DENIED");
                    wheel.requireControl(controlId);
                    if (room.pauseExpiresAt != null) throw new RoomError(CONFLICT, "TEACHER_SPEAKING");
                    if (!wheel.spin(now, 3600)) return room.view(sessionId);
                }
                case ASSESS -> {
                    if (wheel.phase(now) == LuckyWheel.Phase.READY && wheel.pupil != null) wheel.requireControl(controlId);
                    if (!wheel.assess(mark, now)) return room.view(sessionId);
                    room.rewards.grade(room.questionIndex, wheel.pupil.id(), RoomRewards.Outcome.valueOf(mark.name()));
                    if (mark == LuckyWheel.Mark.CORRECT || mark == LuckyWheel.Mark.COMPLETED) {
                        room.passedRounds.add(room.questionIndex);
                        room.rewardFriends();
                    }
                    room.state = ROUND_REVEALED;
                    room.clearPause();
                }
            }
            room.revision++;
            return room.view(sessionId);
        });
    }

    RoomView buzz(String code, String sessionId, UUID gameId, String roundId, UUID attemptId, Long version) {
        return access(code, room -> {
            room.requireActive();
            String player = room.requireChildKey(sessionId);
            room.requireGame(gameId);
            if (room.state == FINISHED) return room.view(sessionId);
            room.requireAttempt(roundId, attemptId);
            if (room.pauseExpiresAt != null) throw new RoomError(CONFLICT, "TEACHER_SPEAKING");
            if (room.mystery == null) throw new RoomError(CONFLICT, "INVALID_STATE");
            long now = clock.millis();
            var phase = room.mystery.phase(now);
            if (room.state == ROUND_OPEN && Objects.equals(version, room.mystery.version)
                    && (phase == MysteryGame.Phase.RUNNING || phase == MysteryGame.Phase.FULLY_REVEALED || phase == MysteryGame.Phase.MANUAL)) {
                room.mystery.buzz(player, now);
                room.revision++;
            }
            return room.view(sessionId);
        });
    }

    RoomView mysteryAnswer(String code, String sessionId, UUID gameId, String roundId, UUID attemptId, Long version, UUID option) {
        return access(code, room -> {
            room.requireActive();
            String player = room.requireChildKey(sessionId);
            room.requireGame(gameId);
            if (room.state == FINISHED) return room.view(sessionId);
            room.requireAttempt(roundId, attemptId);
            if (room.pauseExpiresAt != null) throw new RoomError(CONFLICT, "TEACHER_SPEAKING");
            var mystery = room.mystery;
            if (mystery == null) throw new RoomError(CONFLICT, "INVALID_STATE");
            if (room.state != ROUND_OPEN || !Objects.equals(version, mystery.version) || !mystery.canChoose()
                    || !player.equals(mystery.buzzer)) return room.view(sessionId);
            if (mystery.pendingOption != null) return room.view(sessionId);
            if (Boolean.FALSE.equals(room.autoReveal)) mystery.submit(option);
            else room.evaluateMysteryChoice(option);
            room.revision++;
            return room.view(sessionId);
        });
    }

    RoomView choose(String code, String sessionId, String roundId, UUID attemptId, String choice) {
        return choose(code, sessionId, roundId, attemptId, choice, null, null);
    }

    RoomView choose(String code, String sessionId, String roundId, UUID attemptId, String choice, Integer position, Integer step) {
        return choose(code, sessionId, roundId, attemptId, choice, position, step, null);
    }

    RoomView choose(String code, String sessionId, String roundId, UUID attemptId, String choice, Integer position, Integer step, UUID gameId) {
        return access(code, room -> {
            room.requireActive();
            String player = room.requireChildKey(sessionId);
            if (room.state == FINISHED) return room.view(sessionId);
            if (room.pauseExpiresAt != null) throw new RoomError(CONFLICT, "TEACHER_SPEAKING");
            if (room.state == INTRO || room.mode == GameDeck.Mode.SAY_IT || room.mode == GameDeck.Mode.GUESS_PICTURE || room.wheel != null) {
                throw new RoomError(CONFLICT, "INVALID_STATE");
            }
            room.requireAttempt(roundId, attemptId);
            if (room.adventure != null) {
                room.requireGame(gameId);
                room.requireAdventureStation(roundId, attemptId, ROUND_OPEN, ROUND_REVEALED);
                if (room.state == ROUND_REVEALED) return room.view(sessionId);
            }
            if (room.mode == GameDeck.Mode.FIND_OBJECTS) {
                room.requireGame(gameId);
                room.findChoice(player, choice, step);
                room.revealWhenComplete();
                return room.view(sessionId);
            }
            if (room.mode == GameDeck.Mode.MISSING_LETTERS) {
                if (Boolean.TRUE.equals(room.autoReveal) && room.state == ROUND_REVEALED) return room.view(sessionId);
                room.placeLetter(player, position, step, choice);
                room.revealWhenComplete();
                return room.view(sessionId);
            }
            if (room.mode == GameDeck.Mode.WORD_RACE || room.mode == GameDeck.Mode.SENTENCE_FRAME && SentenceBuilder.generated(room.question().options())) {
                room.requireGame(gameId);
                if (Boolean.TRUE.equals(room.autoReveal) && room.state == ROUND_REVEALED) return room.view(sessionId);
                room.requireState(ROUND_OPEN);
                room.requireChoiceWindow();
                var question = room.question();
                boolean ordered = SentenceBuilder.ordered(question.options());
                String selected = ordered && choice != null ? SentenceBuilder.canonicalChoice(question, choice) : choice;
                if (selected == null || !ordered && !question.options().contains(selected)) throw new RoomError(BAD_REQUEST, "INVALID_CHOICE");
                if (selected.equals(room.choices.put(player, selected))) return room.view(sessionId);
                if (room.currentReview == null) room.results.participate(player, room.questionIndex + 1);
                room.revision++;
                room.revealWhenComplete();
                return room.view(sessionId);
            }
            String existing = room.choices.get(player);
            if (existing != null) {
                if (existing.equals(choice)) {
                    return room.view(sessionId);
                }
                throw new RoomError(CONFLICT, "ALREADY_CHOSEN");
            }
            room.requireState(ROUND_OPEN);
            room.requireChoiceWindow();
            if (!room.question().options().contains(Objects.toString(choice, ""))) {
                throw new RoomError(BAD_REQUEST, "INVALID_CHOICE");
            }
            room.choices.put(player, choice);
            room.results.recordPending(player, room.choiceResult(choice));
            room.revision++;
            room.revealWhenComplete();
            return room.view(sessionId);
        });
    }

    RoomView findImageFailure(String code, String sessionId, UUID gameId, String roundId, UUID attemptId, UUID imageId) {
        return access(code, room -> {
            room.requireActive();
            room.requireChildKey(sessionId);
            room.requireGame(gameId);
            room.requireAttempt(roundId, attemptId);
            if (room.findRound == null || imageId == null || !room.includesImage(imageId.toString()))
                throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
            if (room.findRound.imageFailures.add(imageId.toString())) room.revision++;
            return room.view(sessionId);
        });
    }

    RoomView spoken(String code, String sessionId, String roundId, UUID attemptId) {
        return access(code, room -> {
            room.requireActive();
            String player = room.requireChildKey(sessionId);
            room.requireSpeakingRound(roundId, attemptId);
            if (room.spokenReady.add(player)) {
                room.results.participate(player, room.questionIndex + 1);
                room.revision++;
            }
            return room.view(sessionId);
        });
    }

    ReviewLesson reviewLesson(String code, String sessionId) {
        return reviewLesson(code, sessionId, null);
    }

    ReviewLesson reviewLesson(String code, String sessionId, UUID gameId) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            if (gameId == null) room.requireState(FINISHED);
            var completed = room.completedGames.get(gameId == null ? room.gameId : gameId);
            if (completed == null || completed.review() == null) throw new RoomError(NOT_FOUND, "REPORT_NOT_FOUND");
            if (completed.review().cards().isEmpty()) {
                throw new RoomError(CONFLICT, "NO_HARD_WORDS");
            }
            return completed.review();
        });
    }

    AdventureLearning.Summary learningSummary(String code, String sessionId, UUID gameId) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            var saved = room.completedGames.get(gameId);
            if (saved == null || saved.learning() == null) throw new RoomError(NOT_FOUND, "REPORT_NOT_FOUND");
            return saved.learning();
        });
    }

    private <T> T access(String code, Function<Room, T> action) {
        return access(findRoom(code), action);
    }

    void requireKnownRoom(String code) {
        findRoom(code);
    }

    private Room findRoom(String code) {
        Room room = rooms.get(code.toUpperCase(Locale.ROOT));
        if (room == null) {
            throw new RoomError(NOT_FOUND, "ROOM_NOT_FOUND");
        }
        return room;
    }

    private <T> T access(Room room, Function<Room, T> action) {
        boolean changed = false;
        try {
            synchronized (room) {
                long previous = room.revision;
                try {
                    Instant now = clock.instant();
                    room.expire(now);
                    return action.apply(room);
                } finally {
                    changed = room.revision != previous;
                    if (changed) room.saveStars();
                }
            }
        } finally {
            if (changed) {
                events.publishEvent(new Changed(room.code));
            }
        }
    }

    @Scheduled(fixedDelay = 250)
    void tickRooms() {
        Instant now = clock.instant();
        rooms.forEach((code, entry) -> {
            var frame = access(entry, room -> {
                if (room.purgeAt != null && !now.isBefore(room.purgeAt)) rooms.remove(code, room);
                return room.tickAdventure(now.toEpochMilli());
            });
            if (frame != null) events.publishEvent(frame);
        });
    }

    boolean hasActiveClassroom() {
        Instant now = clock.instant();
        return rooms.values().stream().anyMatch(room -> {
            synchronized (room) {
                return now.isBefore(room.expiresAt) && room.state != CLOSED;
            }
        });
    }


    private static final class Room {
        final String code;
        Instant expiresAt;
        final Instant maxExpiresAt;
        // Room state is keyed by seat. Changing browsers only updates this session binding.
        final Map<String, String> playerKeys = new LinkedHashMap<>();
        final Map<String, Participant> players = new LinkedHashMap<>();
        final Map<String, String> choices = new LinkedHashMap<>();
        MysteryGame mystery;
        List<FindObjects.Question> findPlan;
        LuckyWheel wheel;
        FindObjects.Round findRound;
        final Set<String> spokenReady = new LinkedHashSet<>();
        String invitedSpeaker;
        final Set<String> removedPlayers = new LinkedHashSet<>();
        // Legacy class progress for existing room clients. Personal awards live in RoomRewards.
        final Set<Integer> passedRounds = new LinkedHashSet<>();
        final Set<Integer> revealedRounds = new LinkedHashSet<>();
        final Set<Integer> difficultCards = new LinkedHashSet<>();
        final Map<String, MissingLetters.Progress> letterProgress = new LinkedHashMap<>();
        boolean lettersHint;
        final RoomResults results = new RoomResults();
        final RoomRewards rewards = new RoomRewards();
        final Map<String, RoomRewards.Outcome> mysteryOutcomes = new LinkedHashMap<>();
        final RoomScreens screens = new RoomScreens();
        final RoomRejoinCodes rejoinCodes = new RoomRejoinCodes();
        final Map<UUID, CompletedGame> completedGames = new LinkedHashMap<>();
        GameDeck.Mode mode;
        final Clock clock;
        final Duration previewTime;
        final int capacity;
        final boolean prefer3d;
        final WebsiteSettings.Look appearance;
        final WebsiteSettings.Sound sound;
        int totalRounds;
        boolean introduceWords;
        UUID gameId;
        GameDeck game;
        volatile String teacher;
        String teacherName;
        String lessonName;
        Curriculum.Selection curriculum;
        Integer configuredChoiceCount;
        RoomView.State state = LOBBY;
        boolean showReadingPrompt = true;
        boolean roundPassed;
        long revision = 1;
        private record RunQuestion(int sourceIndex, GameDeck.Question question) {}
        List<RunQuestion> runQuestions = List.of();
        int questionIndex = -1;
        int attemptNumber;
        UUID attemptId;
        int introIndex;
        UUID introStepId;
        String endReason;
        String closedBy;
        Instant purgeAt;
        RoomView.Report report;
        Instant choicesOpenAt;
        Instant pauseExpiresAt;
        Instant teacherSeenAt;
        Instant seenAt;
        long pauseVersion;
        final PupilStore pupils;
        private boolean spaceOpen;
        Instant spaceClosedAt;
        /** The children the teacher chose for this room, by their id. */
        final Map<UUID, Seat> seats = new LinkedHashMap<>();

        Room(String code, String teacher, Instant expiresAt, GameSetup game, String teacherName,
             Clock clock, Duration previewTime, int capacity, boolean prefer3d,
             WebsiteSettings.Look appearance, WebsiteSettings.Sound sound, PupilStore pupils) {
            this.pupils = pupils;
            this.code = code;
            this.teacher = teacher;
            this.expiresAt = expiresAt;
            this.maxExpiresAt = expiresAt.plus(MAX_EXTENSION);
            this.clock = clock;
            this.previewTime = previewTime;
            this.capacity = capacity;
            this.prefer3d = prefer3d;
            this.appearance = appearance;
            this.sound = sound;
            this.teacherName = teacherName;
            prepareGame(game);
        }

        UUID stoppedGameId;
        Boolean autoReveal;
        int raceQuestionLimit;
        UUID racePupil;
        AdventureRace adventure;
        AdventureReview smartReview;
        AdventureReview.Question currentReview;
        AdventureLearning learningRun;
        String learningPupilKey;
        final Set<UUID> openedLearningQuestions = new LinkedHashSet<>();
        boolean explicitlyAssisted;
        AdventureLearning.Victory closedAdventure;
        String closedAdventureTeacher;
        String closedAdventureStudent;
        final Map<String, LiveSocket> sockets = new LinkedHashMap<>();

        void prepareGame(GameSetup setup) {
            var configuredDeck = setup.deck();
            var next = configuredDeck.mode() == GameDeck.Mode.FIND_OBJECTS && setup.autoReveal() != null
                ? configuredDeck.withFindSettings(FindObjects.Settings.resolve(configuredDeck.findSettings()).withRevealMode(setup.autoReveal()
                    ? FindObjects.RevealMode.AUTO : FindObjects.RevealMode.TEACHER_CONTROLLED)) : configuredDeck;
            boolean race = next.mode() == GameDeck.Mode.WORD_RACE;
            if (race && players.size() > 1) throw new RoomError(CONFLICT, "RACE_SOLO_ONLY");
            int limit = race ? WordRace.length(setup.raceQuestions()) : 0;
            var nextFindPlan = next.mode() == GameDeck.Mode.FIND_OBJECTS ? FindSceneResolver.prepare(next, false).questions() : null;
            var nextWheel = next.mode() == GameDeck.Mode.LUCKY_WHEEL
                ? new LuckyWheel(next.cards(), LuckyWheel.Settings.resolve(next.wheelSettings())) : null;
            var order = next.racePool() == null ? next.questionOrder() : next.racePool().order(limit);
            if (race && next.racePool() == null && limit > 0) order = order.subList(0, Math.min(order.size(), limit));
            if (nextFindPlan != null) {
                // Keep each prepared scene together while shuffling the scenes and their targets.
                var scenes = new LinkedHashMap<FindObjects.Scene, List<Integer>>();
                for (int index : order) scenes.computeIfAbsent(nextFindPlan.get(index).scene(), key -> new ArrayList<>()).add(index);
                order = scenes.values().stream().flatMap(List::stream).toList();
            }
            runQuestions = order.stream().map(index -> {
                var question = next.questions().get(index);
                return new RunQuestion(index, next.mode() == GameDeck.Mode.TRUE_FALSE || next.mode() == GameDeck.Mode.LUCKY_WHEEL
                    ? question : question.shuffleOptions());
            }).toList();
            game = next;
            mode = game.mode();
            autoReveal = mode == GameDeck.Mode.SAY_IT || mode == GameDeck.Mode.LUCKY_WHEEL
                || mode == GameDeck.Mode.GUESS_PICTURE && MysteryGame.Settings.resolve(game.mysterySettings()).answerMode() == MysteryGame.AnswerMode.SPOKEN
                ? Boolean.FALSE : setup.autoReveal();
            mystery = null;
            findRound = null;
            findPlan = nextFindPlan;
            wheel = nextWheel;
            gameId = UUID.randomUUID();
            stoppedGameId = null;
            lessonName = setup.lessonName();
            curriculum = setup.curriculum();
            configuredChoiceCount = setup.choiceCount();
            raceQuestionLimit = race ? limit : 0;
            racePupil = null;
            introduceWords = mode != GameDeck.Mode.GUESS_PICTURE && findPlan == null && wheel == null && setup.introduceWords();
            totalRounds = wheel == null ? runQuestions.size() : wheel.totalTurns;
            adventure = race && next.racePool() != null && next.racePool().settings().gameplay() == WordRace.Gameplay.ADVENTURE
                ? new AdventureRace(gameId, totalRounds) : null;
            smartReview = adventure == null ? null : new AdventureReview(next.racePool());
            currentReview = null;
            learningRun = null;
            learningPupilKey = null;
            openedLearningQuestions.clear();
            explicitlyAssisted = false;
            state = LOBBY;
            questionIndex = -1;
            attemptNumber = 0;
            attemptId = null;
            introIndex = 0;
            introStepId = null;
            choicesOpenAt = null;
            roundPassed = false;
            report = null;
            screens.clear();
            choices.clear();
            clearLetters();
            spokenReady.clear();
            invitedSpeaker = null;
            clearDesk();
            passedRounds.clear();
            revealedRounds.clear();
            difficultCards.clear();
            results.reset(players);
            rewards.nextGame(List.of(mode, game.sourceCards().stream().map(Lesson.Card::word).sorted().toList()));
        }

        boolean spaceOpen() { return spaceOpen && (state == LOBBY || state == FINISHED); }

        void closeSpace() {
            if (!spaceOpen) return;
            spaceOpen = false;
            spaceClosedAt = clock.instant();
            for (var seat : seats.values()) seat.place = null;
        }

        ChildPlace childPlace(Seat seat) {
            return new ChildPlace(seat.pupil, Math.max(0, clock.millis() - seat.touchedAt), seat.place);
        }

        /** In the children's spaces the teacher points for one child at a time. */
        Set<String> spacePointerAudience(UUID pupil, String target) {
            var seat = seats.get(pupil);
            if (seat == null || !isTaken(seat) || target != null && !target.equals("board:kid-stage") && !target.startsWith("kid:")) return Set.of();
            return playerKeys.entrySet().stream().filter(entry -> entry.getValue().equals(seat.player))
                .map(Map.Entry::getKey).collect(java.util.stream.Collectors.toUnmodifiableSet());
        }

        private static final class Seat {
            final UUID pupil;
            String name;
            String avatar;
            String player; // Key in players; kept after leaving so the child returns to the same place.
            UUID participant;
            int savedStars;
            List<Object> shown;
            RoomSockets.Place place;
            long touchedAt;
            Seat(Pupil pupil) {
                this.pupil = pupil.id();
                name = pupil.name();
                avatar = pupil.avatar();
            }
        }

        void addSeat(Pupil pupil) { seats.put(pupil.id(), new Seat(pupil)); }

        boolean isTaken(Seat seat) { return seat.player != null && players.containsKey(seat.player); }

        Seat seatOf(String player) {
            return seats.values().stream().filter(seat -> player.equals(seat.player)).findFirst().orElse(null);
        }

        /** A child who typed a name before the teacher chose: the only one in a 1–1 room, or the one with the same name. */
        String guestFor(Pupil pupil, java.util.Collection<String> matched) {
            return players.entrySet().stream()
                .filter(entry -> seatOf(entry.getKey()) == null && !matched.contains(entry.getKey()))
                .filter(entry -> capacity == 1 || pupil.name().equalsIgnoreCase(entry.getValue().name()))
                .map(Map.Entry::getKey).findFirst().orElse(null);
        }

        /** The child stays connected, and the stars already earned in this room move to the wallet. */
        void seatGuest(Seat seat, String player) {
            seat.player = player;
            rememberPlayer(player, seat.avatar, seat.name, players.get(player).joinedAt());
            seat.participant = players.get(player).id();
        }

        String takeSeat(Seat seat, String sessionId) {
            if (seat.player == null) seat.player = UUID.randomUUID().toString();
            else playerKeys.values().removeIf(seat.player::equals);
            playerKeys.put(sessionId, seat.player);
            rememberPlayer(seat.player, seat.avatar, seat.name, clock.instant());
            seat.participant = players.get(seat.player).id();
            return seat.player;
        }

        /** Stars reach the child's wallet as soon as they are earned. Repeating a question never takes any back. */
        void saveStars() {
            for (var seat : seats.values()) {
                if (seat.participant == null) continue;
                int stars = rewards.view(seat.participant).sessionStars();
                if (stars <= seat.savedStars) continue;
                pupils.credit(seat.pupil, stars - seat.savedStars, 0);
                seat.savedStars = stars;
                seat.shown = null; // The wallet moved, so the next purchase must be shown even if it lands on an old amount.
            }
        }

        RoomView.Savings savings(String player) {
            var seat = seatOf(player);
            if (seat == null) return null;
            saveStars();
            Pupil pupil;
            try { pupil = pupils.find(seat.pupil); }
            catch (RoomError unreadable) { return null; } // A storage problem must not interrupt the lesson.
            return pupil == null ? null : new RoomView.Savings(seat.pupil, pupil.wallet(), pupil.state().wish());
        }

        List<RoomView.Seat> seatViews() {
            return seats.isEmpty() ? null : seats.values().stream()
                .map(seat -> new RoomView.Seat(seat.pupil, seat.avatar, seat.name, isTaken(seat))).toList();
        }

        boolean isTeacher(String sessionId) {
            return teacher != null && teacher.equals(sessionId);
        }

        void requireTeacher(String sessionId) {
            if (!isTeacher(sessionId)) {
                throw new RoomError(FORBIDDEN, "TEACHER_ONLY");
            }
        }

        String requireChildKey(String sessionId) {
            String player = playerKeys.get(sessionId);
            if (!players.containsKey(player)) {
                throw new RoomError(FORBIDDEN, "CHILD_ONLY");
            }
            return player;
        }

        void renamePlayer(String target, String name) {
            Participant player = players.get(target);
            String displayName = requirePlayerName(name);
            if (!Objects.equals(player.name(), displayName)) {
                rememberPlayer(target, player.avatar(), displayName, player.joinedAt());
                revision++;
            }
        }

        void rememberPlayer(String sessionId, String avatar, String name, Instant joinedAt) {
            players.put(sessionId, results.remember(sessionId, avatar, name, joinedAt));
        }

        void findChoice(String player, String choice, Integer step) {
            var previous = findRound.progress.get(player);
            if (step == null || step < 0) throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
            if (previous != null) {
                if (step == 0 && previous.selected().equals(choice)) return;
                throw new RoomError(CONFLICT, "FIND_ALREADY_ANSWERED");
            }
            requireState(ROUND_OPEN);
            if (findRound.phase != FindObjects.Phase.RUNNING) throw new RoomError(CONFLICT, "ROUND_NOT_READY");
            if (step != 0) throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
            var object = findRound.question.scene().objects().stream().filter(item -> item.id().equals(choice)).findFirst()
                .orElseThrow(() -> new RoomError(BAD_REQUEST, "INVALID_CHOICE"));
            String word = game.cards().stream().filter(card -> card.picture().value().equals(object.imageId())).findFirst().orElseThrow().word();
            boolean waiting = game.findSettings().revealMode() == FindObjects.RevealMode.TEACHER_CONTROLLED;
            var progress = new FindObjects.Progress(1, choice, findRound.question.target().equals(choice), waiting, word);
            findRound.progress.put(player, progress);
            results.recordFindAttempt(player, questionIndex + 1);
            if (!waiting) gradeFind(player, progress);
            revision++;
        }

        boolean publishFind(Map<UUID, Integer> attempts) {
            if (findRound == null || game.findSettings().revealMode() != FindObjects.RevealMode.TEACHER_CONTROLLED)
                throw new RoomError(CONFLICT, "INVALID_STATE");
            if (findRound.phase != FindObjects.Phase.RUNNING) return false;
            if (attempts == null || attempts.isEmpty() || attempts.size() > capacity)
                throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
            boolean changed = false;
            for (var entry : players.entrySet()) {
                var progress = findRound.progress.get(entry.getKey());
                if (progress == null || !progress.awaiting() || !Objects.equals(attempts.get(entry.getValue().id()), progress.attempts()))
                    continue;
                var published = new FindObjects.Progress(progress.attempts(), progress.selected(), progress.correct(), false, progress.word());
                findRound.progress.put(entry.getKey(), published);
                gradeFind(entry.getKey(), published);
                changed = true;
            }
            return changed;
        }

        void requireFindDiscard(boolean confirmed) {
            if (!confirmed && findRound.progress.values().stream().anyMatch(FindObjects.Progress::awaiting))
                throw new RoomError(CONFLICT, "FIND_AWAITING_REVEAL");
        }

        void gradeFind(String player, FindObjects.Progress answer) {
            rewardPlayer(player, answer.correct() ? RoomRewards.Outcome.CORRECT : RoomRewards.Outcome.INCORRECT);
            choices.put(player, answer.correct() ? question().answer() : answer.selected());
            var missed = answer.correct() ? null : new RoomView.MissedQuestion(questionIndex + 1, null, null, null, question().answerWord());
            results.record(player, new RoomResults.Attempt(questionIndex + 1, answer.attempts(), questionIndex, null, answer.correct(), missed));
        }

        void recordChoice(String sessionId, String choice) {
            results.record(sessionId, choiceResult(choice));
        }

        RoomResults.Attempt choiceResult(String choice) {
            var question = question();
            String word = question.wordForChoice(choice);
            boolean correct = question.answer().equals(choice);
            var missed = correct ? null : new RoomView.MissedQuestion(questionIndex + 1, switch (mode) {
                case MEANING_WORD, SENTENCE_FRAME -> question.clue();
                case WORD_RACE -> question.clue();
                case PICTURE_WORD, MISSING_LETTERS, GUESS_PICTURE -> null;
                default -> question.prompt();
            }, question.cluePicture(), mode == GameDeck.Mode.SAY_IT || mode == GameDeck.Mode.GUESS_PICTURE ? null : word,
                mode == GameDeck.Mode.TRUE_FALSE ? question.answer() : question.answerWord());
            return new RoomResults.Attempt(questionIndex + 1, attemptNumber,
                questionIndex, word, correct, missed, adventure != null && adventureAssisted());
        }

        void placeLetter(String player, Integer position, Integer step, String letter) {
            requireState(ROUND_OPEN);
            requireChoiceWindow();
            var puzzle = question().letters();
            if (position == null || step == null || step < 0 || letter == null
                || !puzzle.blanks().contains(position) || !puzzle.options().contains(letter)) {
                throw new RoomError(BAD_REQUEST, "INVALID_CHOICE");
            }
            var progress = letterProgress.computeIfAbsent(player, ignored -> new MissingLetters.Progress());
            if (step < progress.step) return;
            if (step != progress.step) {
                throw new RoomError(CONFLICT, "STALE_LETTER");
            }
            progress.place(position, letter);
            results.participate(player, questionIndex + 1);
            revision++;
        }

        void clearLetters() {
            letterProgress.clear();
            lettersHint = false;
        }

        boolean includesMissedImage(String sessionId, String id) {
            return results.forChild(sessionId).missedQuestions().stream().map(RoomView.MissedQuestion::picture)
                .anyMatch(picture -> picture != null && picture.kind() == Lesson.PictureKind.UPLOAD && picture.value().equals(id));
        }

        String sessionForKey(String player) {
            return playerKeys.entrySet().stream().filter(entry -> entry.getValue().equals(player))
                .map(Map.Entry::getKey).findFirst().orElseThrow();
        }

        String keyForPlayer(String selector) {
            var matches = players.entrySet().stream().filter(entry -> {
                var player = entry.getValue();
                return player.id().toString().equals(selector) || player.avatar().equals(selector);
            }).limit(2).toList();
            if (matches.size() != 1) throw new RoomError(NOT_FOUND, "PLAYER_NOT_FOUND");
            return matches.getFirst().getKey();
        }

        void requireAvatar(String avatar) {
            if (!AVATARS.contains(Objects.toString(avatar, ""))) {
                throw new RoomError(BAD_REQUEST, "INVALID_AVATAR");
            }
        }

        void requireGame(UUID expected) {
            if (!gameId.equals(expected)) throw new RoomError(CONFLICT, "STALE_GAME");
        }

        GameDeck.Question question() {
            return currentReview == null ? runQuestions.get(questionIndex).question() : currentReview.content();
        }

        String roundId() {
            return currentReview == null ? "round-" + (questionIndex + 1) : "review-" + currentReview.id();
        }

        WordRace.Item raceItem(int index) {
            return game.racePool() == null || index < 0 ? null : game.racePool().items().get(runQuestions.get(index).sourceIndex());
        }

        WordRace.Type raceType() {
            if (currentReview != null) return currentReview.type();
            var item = raceItem(questionIndex);
            return item == null ? WordRace.Type.PICTURE_WORD : item.type();
        }

        void showIntro(int index) {
            clearPause();
            clearDesk();
            introIndex = index;
            introStepId = UUID.randomUUID();
            state = INTRO;
        }

        boolean includesImage(String id) {
            if (state == INTRO) {
                Lesson.Picture picture = game.introCards().get(introIndex).picture();
                return picture != null && picture.kind() == Lesson.PictureKind.UPLOAD && picture.value().equals(id);
            }
            if (wheel != null) return (state == ROUND_OPEN || state == ROUND_REVEALED) && wheel.includesImage(id);
            if (adventure != null && !adventure.inStation()) return false;
            return (state == ROUND_OPEN || state == ROUND_REVEALED) &&
                (findRound != null ? findRound.question.scene().objects().stream().anyMatch(object -> object.imageId().equals(id))
                    : question().includesImage(id, state == ROUND_REVEALED));
        }

        RoomView.Intro introCard() {
            Lesson.Card card = game.introCards().get(introIndex);
            return new RoomView.Intro(introIndex + 1, game.introCards().size(), introStepId, card.word(),
                card.meaning(), card.picture());
        }

        void startGame() {
            if (adventure == null) {
                open(0);
                return;
            }
            clearPause();
            clearDesk();
            if (learningRun == null) startAdventureLearning();
            adventure.start(clock.millis());
            state = ROUND_OPEN;
        }

        void startAdventureLearning() {
            var pupil = players.entrySet().iterator().next();
            racePupil = pupil.getValue().id();
            learningPupilKey = pupil.getKey();
            var items = runQuestions.stream().map(round -> game.racePool().items().get(round.sourceIndex())).toList();
            learningRun = new AdventureLearning(gameId, racePupil, items, game.racePool().source(), curriculum, lessonName, game.sourceCards());
        }

        AdventureFrame tickAdventure(long now) {
            if (adventure == null || state != ROUND_OPEN && state != ROUND_REVEALED) return null;
            var before = adventure.phase();
            long tick = adventure.tick();
            sockets.values().removeIf(socket -> now - socket.seen() > 18000);
            boolean connected = sockets.values().stream().anyMatch(socket -> {
                var player = players.get(playerKeys.get(socket.session()));
                return player != null && player.id().equals(racePupil);
            });
            adventure.stepTo(now, connected);
            if (before != adventure.phase()) {
                if (adventure.inStation()) open(adventure.nextQuestion());
                else if (adventure.phase() == AdventureRace.Phase.SUMMARY) finishGame();
                revision++;
                return null;
            }
            if (tick == adventure.tick()) return null;
            Set<String> audience = new LinkedHashSet<>();
            audience.add(teacher);
            playerKeys.forEach((session, key) -> {
                if (players.containsKey(key)) audience.add(session);
            });
            return new AdventureFrame(code, Set.copyOf(audience), new AdventureUpdate(gameId, revision, adventure.telemetry()));
        }

        void requireAdventureStation(String roundId, UUID attempt, RoomView.State... expected) {
            if (!adventure.inStation()) throw new RoomError(CONFLICT, "INVALID_STATE");
            requireState(expected);
            requireAttempt(roundId, attempt);
        }

        boolean adventureCommand(Command command, String roundId, UUID attempt) {
            if (adventure == null) throw new RoomError(CONFLICT, "INVALID_STATE");
            requireState(ROUND_OPEN, ROUND_REVEALED);
            return switch (command) {
                case RACE_PAUSE, RACE_RESUME -> adventure.pause(command == Command.RACE_PAUSE, clock.millis());
                case RACE_STATION -> Integer.toString(adventure.completedStations()).equals(roundId) && adventure.callStation();
                case RACE_FINISH -> {
                    finishAdventure();
                    yield true;
                }
                case RACE_HINT -> {
                    requireAdventureStation(roundId, attempt, ROUND_OPEN);
                    if (adventure.hint()) yield false;
                    adventure.showHint();
                    yield true;
                }
                case RACE_ASSIST -> {
                    requireAdventureStation(roundId, attempt, ROUND_REVEALED);
                    if (roundPassed) yield false;
                    if (currentReview == null) {
                        open(questionIndex);
                        explicitlyAssisted = true;
                    } else {
                        smartReview.assist(currentReview);
                        finishAdventureReview();
                    }
                    yield true;
                }
                default -> throw new IllegalStateException("Invalid Adventure command");
            };
        }

        void completeAdventureQuestion() {
            boolean independent = attemptNumber == 1 && !adventure.hint();
            var outcome = independent ? AdventureRace.Outcome.FIRST_CORRECT : AdventureRace.Outcome.ASSISTED;
            if (!Boolean.TRUE.equals(autoReveal)) rewardAdventureCorrect();
            if (adventure.stationReady()) {
                int next = questionIndex + 1;
                currentReview = smartReview.allocate(adventure.completedStations() + 1, adventure.stations(), raceItem(questionIndex),
                    next < totalRounds ? raceItem(next) : null);
            }
            adventure.answer(outcome, currentReview != null);
            if (currentReview != null) {
                open(questionIndex);
                attemptNumber = 1;
            } else if (adventure.inStation()) {
                open(adventure.nextQuestion());
            } else {
                leaveAdventureStation();
            }
        }

        void skipUnrevealedReview() {
            if (currentReview != null && state != ROUND_REVEALED) {
                recordAdventureLearning(false);
                smartReview.recordReview(currentReview, AdventureReview.Result.SKIPPED, false);
            }
        }

        void finishAdventureReview() {
            skipUnrevealedReview();
            currentReview = null;
            adventure.finishStation();
            leaveAdventureStation();
        }

        void leaveAdventureStation() {
            attemptId = null;
            choices.clear();
            clearPause();
            state = ROUND_OPEN;
        }

        void open(int index) {
            clearPause();
            clearDesk();
            if (questionIndex != index || currentReview != null) explicitlyAssisted = false;
            attemptNumber = questionIndex == index ? attemptNumber + 1 : 1;
            questionIndex = index;
            attemptId = UUID.randomUUID();
            choices.clear();
            mysteryOutcomes.clear();
            mystery = mode == GameDeck.Mode.GUESS_PICTURE
                ? game.mysteryFor(question()) : null;
            var previousFind = findRound;
            findRound = findPlan == null ? null : new FindObjects.Round(findPlan.get(runQuestions.get(index).sourceIndex()));
            if (previousFind != null && findRound != null && previousFind.question.scene() == findRound.question.scene()) {
                findRound.imageFailures.addAll(previousFind.imageFailures);
            }
            clearLetters();
            spokenReady.clear();
            invitedSpeaker = null;
            choicesOpenAt = mode == GameDeck.Mode.SAY_IT || mode == GameDeck.Mode.GUESS_PICTURE || findRound != null || wheel != null
                ? null : clock.instant().plus(previewTime);
            if (adventure != null) {
                choicesOpenAt = clock.instant();
                if (currentReview == null) openedLearningQuestions.add(raceItem(index).id());
            } else if (mode == GameDeck.Mode.WORD_RACE) {
                if (index == 0) {
                    racePupil = players.values().stream().map(Participant::id).findFirst().orElse(null);
                    choicesOpenAt = clock.instant().plusMillis(2310);
                } else {
                    choicesOpenAt = clock.instant();
                }
            }
            if (wheel != null) wheel.begin(wheelPupil());
            state = ROUND_OPEN;
        }

        void requireStandardRound() {
            if (wheel != null) throw new RoomError(CONFLICT, "INVALID_STATE");
        }

        LuckyWheel.Person wheelPerson(Participant player) {
            return new LuckyWheel.Person(player.id(), player.name());
        }

        LuckyWheel.Person wheelPupil() {
            return capacity == 1 && !players.isEmpty() ? wheelPerson(players.values().iterator().next()) : null;
        }

        void refreshWheelPupil() {
            if (wheel != null && state == ROUND_OPEN && wheel.phase(clock.millis()) == LuckyWheel.Phase.READY
                && (wheel.pupil == null || players.values().stream().noneMatch(player -> player.id().equals(wheel.pupil.id())))) {
                wheel.assign(wheelPupil());
            }
        }

        void advance() {
            clearPause();
            clearDesk();
            invitedSpeaker = null;
            int next = questionIndex + 1;
            if (next < totalRounds) {
                open(next);
            } else {
                finishGame();
            }
        }

        void finishAdventure() {
            clearPause();
            currentReview = null;
            adventure.finishEarly();
            finishGame();
        }

        void finishEarly() {
            if (state == ROUND_OPEN && mystery != null && !mysteryOutcomes.isEmpty()) {
                mysteryOutcomes.keySet().forEach(player -> recordChoice(player, "mystery-unanswered"));
                difficultCards.add(questionIndex);
            }
            results.discardUnpublished();
            clearPause();
            clearDesk();
            clearLetters();
            choices.clear();
            mysteryOutcomes.clear();
            invitedSpeaker = null;
            mystery = null;
            findRound = null;
            finishGame(revealedRounds.size());
        }

        void finishGame() {
            finishGame(null);
        }

        void finishGame(Integer completedRounds) {
            if (state == FINISHED) return;
            choicesOpenAt = null;
            state = FINISHED;
            for (var seat : seats.values()) if (isTaken(seat)) pupils.credit(seat.pupil, 0, 1);
            if (completedRounds == null && (adventure == null || adventure.complete()))
                players.values().forEach(player -> rewards.finish(player.id()));
            var playedCards = runQuestions.stream().map(question -> game.cards().get(question.sourceIndex())).toList();
            report = results.summarize(playedCards, difficultCards, totalRounds, findPlan != null, rewards);
            if (completedRounds != null) {
                report = new RoomView.Report(report.totalWords(), totalRounds, report.players(), report.hardWords(), null, completedRounds);
            }
            if (wheel != null) {
                var summary = wheel.summary(null);
                report = new RoomView.Report(LuckyWheel.eligible(game.cards(), wheel.settings.mode()).size(),
                    totalRounds, report.players(), report.hardWords(), summary, completedRounds);
            }
            String title = lessonName != null ? lessonName : mode == GameDeck.Mode.FARM ? "Farm Animals" : "Bài từ vựng";
            var cardsByWord = new LinkedHashMap<String, Lesson.Card>();
            game.sourceCards().forEach(card -> cardsByWord.put(card.word(), card));
            if (mode == GameDeck.Mode.WORD_RACE) playedCards.forEach(card -> cardsByWord.putIfAbsent(card.word(), card));
            var reviewCards = report.hardWords().stream().map(item -> cardsByWord.get(item.term().word())).toList();
            var at = clock.instant();
            var summary = new RoomView.FinishedGame(gameId, title, at, report,
                mode == GameDeck.Mode.WORD_RACE ? raceView() : null);
            var learning = adventure == null ? null : buildLearningSummary(
                adventure.complete() ? AdventureLearning.Completion.COMPLETED : AdventureLearning.Completion.ENDED_EARLY, at);
            archive(new CompletedGame(summary, new ReviewLesson(gameId, title, reviewCards), learning));
        }

        void archiveCancelledAdventure() {
            if (learningRun != null && !completedGames.containsKey(gameId))
                archive(new CompletedGame(null, null, buildLearningSummary(AdventureLearning.Completion.CANCELLED, clock.instant())));
        }

        void archive(CompletedGame completed) {
            completedGames.putIfAbsent(gameId, completed);
            if (completed.learning() == null) return;
            var retained = completedGames.entrySet().stream().filter(entry -> entry.getValue().learning() != null)
                .map(Map.Entry::getKey).toList();
            if (retained.size() <= LEARNING_HISTORY_LIMIT) return;
            var oldest = retained.getFirst();
            var legacy = completedGames.get(oldest);
            if (legacy.summary() == null) completedGames.remove(oldest);
            else completedGames.put(oldest, new CompletedGame(legacy.summary(), legacy.review(), null));
        }

        AdventureLearning.Summary buildLearningSummary(AdventureLearning.Completion completion, Instant at) {
            if (learningRun == null) return null;
            var earned = rewards.view(racePupil);
            return learningRun.summarize(results.learning(learningPupilKey), openedLearningQuestions, smartReview.scheduled(),
                adventureVictory(completion, earned.gameStars()), earned.sessionStars(), at);
        }

        AdventureLearning.Victory adventureVictory(AdventureLearning.Completion completion, int learningStars) {
            return new AdventureLearning.Victory(completion, adventure.telemetry().stars(), learningStars,
                adventure.progress(), adventure.completedStations(), adventure.stations());
        }

        void recordAdventureLearning(boolean revealed) {
            UUID originalId = currentReview == null ? raceItem(questionIndex).id() : currentReview.originalId();
            String choice = revealed ? choices.get(learningPupilKey) : null;
            var assistance = adventureAssisted()
                ? AdventureLearning.Assistance.ASSISTED : AdventureLearning.Assistance.UNKNOWN;
            var official = learningRun.attempt(attemptId, originalId, currentReview, question(), choice,
                revealed, roundPassed, assistance, adventure.completedStations() + 1, clock.instant());
            results.recordLearning(learningPupilKey, official, currentReview == null && choice != null ? choiceResult(choice) : null);
        }

        boolean adventureAssisted() { return explicitlyAssisted || adventure.hint(); }

        void requireChoiceWindow() {
            if (clock.instant().isBefore(choicesOpenAt)) throw new RoomError(CONFLICT, "ROUND_NOT_READY");
        }

        boolean mysteryCommand(Command command, Integer tile, Integer openedCount, Long version, String selectedPlayer) {
            long now = clock.millis();
            var phase = mystery.phase(now);
            if ((version != null || mystery.settings.auto() || command == Command.MYSTERY_START || command == Command.MYSTERY_HINT)
                    && !Objects.equals(version, mystery.version)) return false;
            switch (command) {
                case MYSTERY_OPEN -> {
                    if (tile == null || tile < 0 || tile >= mystery.order.size()) throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
                    if (phase != MysteryGame.Phase.MANUAL && phase != MysteryGame.Phase.RUNNING
                            && phase != MysteryGame.Phase.TEACHER_PAUSED) return false;
                    if (mystery.opened(now).contains(tile)) return false;
                    mystery.extra.add(tile);
                    mystery.retry = false;
                }
                case MYSTERY_START -> {
                    if (phase != MysteryGame.Phase.READY) return false;
                    mystery.start(now);
                }
                case MYSTERY_PAUSE -> {
                    if (phase != MysteryGame.Phase.RUNNING) return false;
                    mystery.pause(now);
                }
                case MYSTERY_RESUME -> {
                    if (phase != MysteryGame.Phase.TEACHER_PAUSED) return false;
                    mystery.resume(now, false);
                }
                case MYSTERY_HINT -> {
                    if (phase != MysteryGame.Phase.BUZZED || mystery.settings.answerMode() != MysteryGame.AnswerMode.HYBRID
                            || mystery.hint) return false;
                    mystery.hint = true;
                    mystery.version++;
                }
                case MYSTERY_RETRY, MYSTERY_DISMISS -> {
                    if (phase == MysteryGame.Phase.MANUAL) {
                        if (command == Command.MYSTERY_DISMISS || mystery.retry || !Integer.valueOf(mystery.extra.size()).equals(openedCount)) return false;
                        String pupil = mysteryPupil(selectedPlayer);
                        mystery.retry = true;
                        if (pupil != null) gradeMysteryWrong(pupil);
                    } else {
                        if (phase != MysteryGame.Phase.BUZZED) return false;
                        if (mystery.buzzer != null) {
                            if (command == Command.MYSTERY_RETRY) gradeMysteryWrong(mystery.buzzer);
                            else mysteryOutcomes.putIfAbsent(mystery.buzzer, RoomRewards.Outcome.SKIPPED);
                        }
                        mystery.resume(now, command == Command.MYSTERY_RETRY);
                    }
                }
                case MYSTERY_CORRECT -> {
                    if (phase == MysteryGame.Phase.READY || phase == MysteryGame.Phase.FEEDBACK
                            || mystery.settings.answerMode() == MysteryGame.AnswerMode.CHOICE) return false;
                    reveal(true, selectedPlayer);
                }
                default -> throw new IllegalStateException("Unexpected mystery command");
            }
            return true;
        }

        void rewardPlayer(String player, RoomRewards.Outcome outcome) {
            var pupil = players.get(player);
            if (pupil != null) rewards.grade(questionIndex, pupil.id(), outcome);
        }

        /** On a turn game only one child answers. The friends who watched share the joy. */
        void rewardFriends() { players.keySet().forEach(player -> rewardPlayer(player, RoomRewards.Outcome.CHEER)); }

        void settleRound() {
            if (mystery != null || wheel != null || currentReview != null) return;
            players.keySet().forEach(player -> rewardPlayer(player, RoomRewards.Outcome.SKIPPED));
        }

        void gradeRevealedChoices() {
            players.keySet().forEach(player -> {
                String answer = choices.get(player);
                rewardPlayer(player, answer == null ? RoomRewards.Outcome.SKIPPED
                    : question().answer().equals(answer) ? RoomRewards.Outcome.CORRECT : RoomRewards.Outcome.INCORRECT);
            });
        }

        void gradeMysteryWrong(String player) {
            mysteryOutcomes.put(player, RoomRewards.Outcome.INCORRECT);
            rewardPlayer(player, RoomRewards.Outcome.INCORRECT);
        }

        void evaluateMysteryChoice(UUID option) {
            if (mystery.answer(option, clock.millis())) reveal(true);
            else gradeMysteryWrong(mystery.buzzer);
        }

        void revealWhenComplete() {
            if (!Boolean.TRUE.equals(autoReveal) || state != ROUND_OPEN || players.isEmpty() || pauseExpiresAt != null
                || mystery != null || wheel != null || mode == GameDeck.Mode.SAY_IT
                || adventure != null && !adventure.inStation()) return;
            boolean complete = mode == GameDeck.Mode.MISSING_LETTERS
                ? players.keySet().stream().allMatch(player -> question().letters().complete(letterProgress.get(player)))
                : players.keySet().stream().allMatch(choices::containsKey);
            if (!complete) return;
            if (findRound != null) findRound.phase = FindObjects.Phase.RESOLVED;
            reveal(false);
        }

        void rewardAdventureCorrect() {
            var outcome = attemptNumber == 1 && !adventure.hint() ? RoomRewards.Outcome.CORRECT : RoomRewards.Outcome.COMPLETED;
            players.keySet().forEach(player -> rewardPlayer(player, outcome));
        }

        String mysteryPupil(String selectedPlayer) {
            if (mystery.buzzer != null) return mystery.buzzer;
            if (selectedPlayer != null) return keyForPlayer(selectedPlayer);
            return players.size() == 1 ? players.keySet().iterator().next() : null;
        }

        void reveal(boolean mysteryCorrect) {
            reveal(mysteryCorrect, null);
        }

        void reveal(boolean mysteryCorrect, String selectedPlayer) {
            String pupil = mystery == null ? null : mysteryPupil(selectedPlayer);
            clearPause();
            invitedSpeaker = null;
            if (mode == GameDeck.Mode.WORD_RACE && adventure == null) {
                choices.forEach(this::recordChoice);
            } else if (mode == GameDeck.Mode.SAY_IT || mode == GameDeck.Mode.SENTENCE_FRAME && SentenceBuilder.generated(question().options())) {
                choices.forEach(this::recordChoice);
            }
            if (mystery != null) {
                if (mysteryCorrect && pupil != null) {
                    var participant = players.get(pupil);
                    if (mysteryOutcomes.remove(pupil) == RoomRewards.Outcome.INCORRECT && participant != null) {
                        rewards.reopen(questionIndex, participant.id());
                    }
                    rewardPlayer(pupil, RoomRewards.Outcome.CORRECT);
                }
                mysteryOutcomes.forEach(this::rewardPlayer);
                if (!mysteryCorrect && pupil != null) rewardPlayer(pupil, RoomRewards.Outcome.SKIPPED);
                if (mysteryCorrect && pupil != null) rewardFriends();
                mystery.reveal(mysteryCorrect, clock.millis());
                String mark = mysteryCorrect ? question().answer() : "mystery-unanswered";
                var targets = mysteryCorrect && pupil != null
                    ? players.keySet().stream().filter(pupil::equals).toList() : players.keySet();
                targets.forEach(player -> {
                    choices.put(player, mark);
                    recordChoice(player, mark);
                });
            }
            if (mode == GameDeck.Mode.MISSING_LETTERS) {
                var puzzle = question().letters();
                letterProgress.forEach((player, progress) -> {
                    if (progress.filled.isEmpty()) return;
                    String choice = puzzle.correct(progress) ? MissingLetters.COMPLETE : puzzle.response(progress);
                    choices.put(player, choice);
                    recordChoice(player, choice);
                });
            }
            if (mystery == null && findRound == null && adventure == null) gradeRevealedChoices();
            if (currentReview == null) {
                revealedRounds.add(questionIndex);
                results.publishPending(questionIndex + 1, attemptNumber);
            }
            long correct = choices.values().stream().filter(question().answer()::equals).count();
            int needed = Math.ceilDiv(players.size() * STAR_THRESHOLD_PERCENT, 100);
            roundPassed = mystery != null ? correct > 0 : needed > 0 && correct >= needed;
            if (smartReview != null) {
                recordAdventureLearning(true);
                var outcome = choices.isEmpty() ? AdventureReview.Result.SKIPPED
                    : roundPassed ? AdventureReview.Result.CORRECT : AdventureReview.Result.INCORRECT;
                boolean assisted = adventureAssisted();
                if (currentReview != null) smartReview.recordReview(currentReview, outcome, assisted);
                else smartReview.recordOriginal(raceItem(questionIndex), adventure.completedStations() + 1, attemptNumber, outcome, assisted);
            }
            if (currentReview == null && roundPassed) {
                passedRounds.add(questionIndex);
                if (adventure != null) {
                    adventure.recoverCorrectAnswer();
                    if (Boolean.TRUE.equals(autoReveal)) rewardAdventureCorrect();
                }
            } else if (currentReview == null) {
                difficultCards.add(questionIndex);
            }
            choicesOpenAt = null;
            state = ROUND_REVEALED;
        }

        void seen(String session) {
            if (isTeacher(session) || players.containsKey(playerKeys.get(session))) seenAt = clock.instant();
        }

        boolean inUse(Instant now) {
            return !sockets.isEmpty() || seenAt != null && now.isBefore(seenAt.plus(RECENTLY_SEEN));
        }

        void extend() {
            Instant next = expiresAt.plus(EXTENSION);
            expiresAt = next.isAfter(maxExpiresAt) ? maxExpiresAt : next;
            revision++;
        }

        void expire(Instant now) {
            if (canExtend() && now.isBefore(expiresAt) && !now.isBefore(expiresAt.minus(EXTEND_BEFORE)) && inUse(now)) extend();
            if (state != CLOSED && !now.isBefore(expiresAt)) {
                end("ROOM_EXPIRED", now);
            } else if (pauseExpiresAt != null && (!now.isBefore(pauseExpiresAt)
                    || !now.isBefore(teacherSeenAt.plus(PAUSE_WITHOUT_TEACHER)))) {
                clearPause();
                revealWhenComplete();
                revision++;
            }
            if (state == ROUND_OPEN && mystery != null && mystery.finishFeedback(now.toEpochMilli())) revision++;
        }

        boolean canPause() {
            return state == INTRO || state == ROUND_OPEN && (adventure == null || adventure.inStation())
                && mode != GameDeck.Mode.SAY_IT;
        }

        void clearPause() {
            if (pauseExpiresAt == null) return;
            pauseExpiresAt = null;
            teacherSeenAt = null;
            pauseVersion++;
        }

        boolean canExtend() {
            return state != CLOSED && expiresAt.isBefore(maxExpiresAt);
        }

        void end(String reason, Instant now) {
            saveStars();
            seats.clear();
            clearPause();
            clearDesk();
            invitedSpeaker = null;
            if (learningRun != null) {
                var completed = completedGames.get(gameId);
                closedAdventure = completed == null ? adventureVictory(AdventureLearning.Completion.ROOM_CLOSED, rewards.view(racePupil).gameStars())
                    : completed.learning().gameplay();
                closedAdventureTeacher = teacher;
                closedAdventureStudent = players.containsKey(learningPupilKey) ? sessionForKey(learningPupilKey) : null;
            }
            state = CLOSED;
            endReason = reason;
            purgeAt = now.plus(RETAIN_CLOSED);
            teacher = null;
            teacherName = null;
            lessonName = null;
            game = null;
            if (adventure != null) adventure.close();
            adventure = null;
            currentReview = null;
            smartReview = null;
            learningRun = null;
            learningPupilKey = null;
            openedLearningQuestions.clear();
            sockets.clear();
            playerKeys.clear();
            players.clear();
            choices.clear();
            clearLetters();
            spokenReady.clear();
            removedPlayers.clear();
            results.clear();
            rewards.clear();
            mysteryOutcomes.clear();
            screens.clear();
            rejoinCodes.clear();
            completedGames.clear();
            findRound = null;
            findPlan = null;
            wheel = null;
            report = null;
            questionIndex = -1;
            runQuestions = List.of();
            attemptId = null;
            passedRounds.clear();
            revealedRounds.clear();
            difficultCards.clear();
            revision++;
        }

        void requireActive() {
            if (state == CLOSED) {
                throw new RoomError(GONE, endReason);
            }
        }

        void requireState(RoomView.State... allowed) {
            for (RoomView.State candidate : allowed) {
                if (state == candidate) {
                    return;
                }
            }
            throw new RoomError(CONFLICT, state == FINISHED ? "ROOM_FINISHED" : "INVALID_STATE");
        }

        void requireAttempt(String roundId, UUID attemptId) {
            if (this.attemptId == null || !roundId().equals(roundId) || !this.attemptId.equals(attemptId)) {
                throw new RoomError(CONFLICT, "STALE_ATTEMPT");
            }
        }

        void requireSpeakingRound(String roundId, UUID attemptId) {
            if (mode != GameDeck.Mode.SAY_IT) throw new RoomError(CONFLICT, "INVALID_STATE");
            requireState(ROUND_OPEN);
            requireAttempt(roundId, attemptId);
        }

        void clearDesk() {
        }

        boolean acceptsPointer(UUID stepId, String target) {
            if (target != null && target.startsWith("art:")) {
                target = target.substring(4);
                if (target.startsWith("board")) return false;
            }
            if (state == INTRO) return stepId.equals(introStepId) && (target == null || target.equals("board") ||
                target.equals("intro-word") || target.equals("speaker:intro") ||
                target.equals("intro-picture") && introCard().picture() != null ||
                target.equals("intro-meaning") && !Objects.toString(introCard().meaning(), "").isBlank());
            if (state != ROUND_OPEN && state != ROUND_REVEALED) return false;
            if (adventure != null && !adventure.inStation()) {
                return stepId.equals(gameId) && adventure.phase() != AdventureRace.Phase.STATION_COMPLETE &&
                    (target == null || target.equals("board:adventure-road"));
            }
            if (!stepId.equals(attemptId)) return false;
            if (target == null || target.equals("board")) return true;
            if (target.startsWith("board:")) return switch (target) {
                case "board:find" -> findRound != null;
                case "board:mystery" -> mystery != null;
                case "board:wheel", "board:wheel-challenge" -> wheel != null;
                case "board:sentence" -> mode == GameDeck.Mode.SENTENCE_FRAME;
                case "board:options" -> switch (mode) {
                    case FARM, LISTEN_PICTURE, PICTURE_WORD, MEANING_WORD, TRUE_FALSE, SENTENCE_FRAME, WORD_RACE -> true;
                    default -> false;
                };
                case "board:classic-road" -> mode == GameDeck.Mode.WORD_RACE && adventure == null;
                case "board:fuel" -> adventure != null && adventure.phase() == AdventureRace.Phase.FUEL_STATION;
                case "board:repair" -> adventure != null && adventure.phase() == AdventureRace.Phase.REPAIR_STATION;
                default -> false;
            };
            boolean revealed = state == ROUND_REVEALED;
            if (findRound != null) {
                if (target.equals("find-prompt")) return revealed || findRound.phase == FindObjects.Phase.RUNNING &&
                    game.findSettings().mode() != FindObjects.Mode.LISTENING;
                if (target.equals("speaker:find")) return findRound.phase == FindObjects.Phase.RUNNING &&
                    game.findSettings().mode() != FindObjects.Mode.READING;
                String objectId = target.startsWith("object:") ? target.substring(7) : null;
                return objectId != null && findRound.question.scene().objects().stream().anyMatch(object -> objectId.equals(object.id()));
            }
            if (wheel != null) {
                var phase = wheel.phase(clock.millis());
                return switch (target) {
                    case "wheel-card", "wheel-prompt" -> phase == LuckyWheel.Phase.CHALLENGE || phase == LuckyWheel.Phase.REVIEWED;
                    case "speaker:wheel", "wheel-result-word", "wheel-meaning" -> phase == LuckyWheel.Phase.REVIEWED && wheel.answerVisibleToPupils();
                    default -> false;
                };
            }
            if (mystery != null) return target.equals("mystery-board") ||
                revealed && (target.equals("answer-word") || target.equals("speaker:answer"));
            var question = question();
            if (mode == GameDeck.Mode.SENTENCE_FRAME && target.startsWith("sentence-")) {
                boolean ordered = SentenceBuilder.ordered(question.options());
                if (target.startsWith("sentence-word:")) return ordered && question.options().contains(target.substring(14));
                if (target.startsWith("sentence-slot:")) {
                    int index = pointerIndex(target, 14);
                    return ordered && index >= 0 && index < question.options().size();
                }
                if (target.equals("sentence-blank")) return !ordered && Objects.toString(question.clue(), "").contains("___");
                if (target.startsWith("sentence-text:") && !ordered && question.clue() != null) {
                    String clue = question.clue();
                    int end = clue.indexOf('\n');
                    int blank = clue.indexOf("___");
                    int index = pointerIndex(target, 14);
                    return index >= 0 && index < (end < 0 ? clue.length() : end) &&
                        (blank < 0 || index < blank || index >= blank + 3) && !Character.isWhitespace(clue.charAt(index)) &&
                        (index == 0 || blank >= 0 && index == blank + 3 || Character.isWhitespace(clue.charAt(index - 1)));
                }
            }
            if (question.letters() != null && target.startsWith("letter:")) {
                var cells = question.letters().cells();
                for (int i = 0; i < cells.size(); i++) {
                    if (target.equals("letter:" + i)) return !cells.get(i).isBlank();
                }
                return false;
            }
            if (question.letters() != null && target.startsWith("letter-option:")) {
                return !revealed && question.letters().options().contains(target.substring(14));
            }
            if (target.startsWith("speaker:option:")) {
                return revealed && mode != GameDeck.Mode.WORD_RACE && mode != GameDeck.Mode.SAY_IT &&
                    question.options().contains(target.substring(15));
            }
            return switch (target) {
                case "prompt" -> showReadingPrompt && (mode == GameDeck.Mode.FARM || mode == GameDeck.Mode.LISTEN_PICTURE);
                case "clue-picture" -> question.cluePicture() != null;
                case "clue-text" -> question.clue() != null;
                case "race-audio" -> mode == GameDeck.Mode.WORD_RACE && raceType() == WordRace.Type.LISTEN_PICTURE;
                case "speaker:prompt" -> mode == GameDeck.Mode.FARM || mode == GameDeck.Mode.LISTEN_PICTURE || mode == GameDeck.Mode.SAY_IT;
                case "speaker:teacher-prompt" -> mode == GameDeck.Mode.FARM || mode == GameDeck.Mode.LISTEN_PICTURE;
                case "speaker:answer" -> revealed && mode != GameDeck.Mode.SAY_IT && mode != GameDeck.Mode.WORD_RACE;
                case "sentence-meaning" -> SentenceBuilder.generated(question.options()) && !question.answerMeaning().isBlank();
                case "sentence-slots" -> SentenceBuilder.ordered(question.options());
                case "answer-word", "answer-meaning", "answer-example" -> revealed && mode != GameDeck.Mode.SAY_IT;
                default -> target.startsWith("option:") && question.options().contains(target.substring(7))
                    && mode != GameDeck.Mode.MISSING_LETTERS && mode != GameDeck.Mode.SAY_IT;
            };
        }

        private int pointerIndex(String target, int prefixLength) {
            int index = 0;
            if (target.length() <= prefixLength || target.length() - prefixLength > 5) return -1;
            for (int i = prefixLength; i < target.length(); i++) {
                char digit = target.charAt(i);
                if (digit < '0' || digit > '9') return -1;
                index = index * 10 + digit - '0';
            }
            return index;
        }

        RoomView.Race raceView() {
            return raceView(false);
        }

        RoomView.Race raceView(boolean teacher) {
            List<String> mastered = new ArrayList<>();
            List<String> review = new ArrayList<>();
            List<String> unfinished = new ArrayList<>();
            List<WordRace.ReviewItem> reviewItems = new ArrayList<>();
            for (int index = 0; index < totalRounds; index++) {
                String id = "round-" + (index + 1);
                if (passedRounds.contains(index)) mastered.add(id);
                else if (difficultCards.contains(index)) {
                    review.add(id);
                    var item = raceItem(index);
                    if (item != null) reviewItems.add(new WordRace.ReviewItem(id, item.id(), item.type()));
                }
                else unfinished.add(id);
            }
            var current = raceItem(questionIndex);
            String revealedText = state != ROUND_REVEALED ? null : raceType() == WordRace.Type.SENTENCE_FRAME
                ? question().answerPrompt() : question().answerWord();
            return new RoomView.Race(racePupil, raceType().name(), adventure == null ? (double) mastered.size() / totalRounds : adventure.progress(),
                List.copyOf(mastered), List.copyOf(review), List.copyOf(unfinished),
                adventure == null ? mastered.size() == totalRounds : adventure.complete(), raceQuestionLimit,
                currentReview != null ? currentReview.id() : current == null ? null : current.id(), List.copyOf(reviewItems), revealedText, adventure == null ? null
                    : adventure.view(teacher && adventure.inStation() && state == ROUND_OPEN
                        && currentReview == null && !choices.isEmpty() && !choices.containsValue(question().answer())),
                teacher && smartReview != null ? smartReview.view(currentReview, state == FINISHED) : null);
        }

        RoomView view(String sessionId) {
            boolean teacher = isTeacher(sessionId);
            String playerKey = playerKeys.get(sessionId);
            Participant participant = players.get(playerKey);
            if (state != CLOSED && !teacher && participant == null) {
                var info = new RoomView.RoomInfo(code, gameId, state, revision, 0, mode, 0,
                    teacherName, 0, players.size(), false, null, expiresAt, false, false, 0,
                    capacity, prefer3d, appearance, sound, null, null, false, null, null, null, false);
                boolean finished = state == FINISHED;
                return new RoomView.Guest(info, finished || !seats.isEmpty() ? List.of() : AVATARS, players.size() >= capacity,
                    finished ? "ROOM_FINISHED" : removedPlayers.contains(sessionId) ? "PLAYER_REMOVED" : null, finished ? null : seatViews());
            }
            boolean speaking = mode == GameDeck.Mode.SAY_IT;
            boolean spelling = mode == GameDeck.Mode.MISSING_LETTERS && (state == ROUND_OPEN || state == ROUND_REVEALED);
            var puzzle = spelling ? question().letters() : null;
            int submitted = findPlan != null && !teacher ? 0
                : spelling ? (int) letterProgress.values().stream().filter(puzzle::complete).count()
                : speaking ? spokenReady.size() : choices.size();
            RoomView.RoundTiming timing = state == ROUND_OPEN && choicesOpenAt != null && (adventure == null || adventure.inStation())
                ? new RoomView.RoundTiming(clock.millis(), choicesOpenAt.toEpochMilli())
                : null;
            RoomView.RoomInfo info = new RoomView.RoomInfo(code, gameId, state, revision, passedRounds.size(), mode, totalRounds,
                teacherName, submitted, players.size(), showReadingPrompt, timing,
                expiresAt, canExtend(), pauseExpiresAt != null, pauseVersion, capacity, prefer3d, appearance, sound,
                game == null ? null : game.lettersSettings(), game == null ? null : game.sourceCards().size(),
                game != null && game.usesDefaultImages(), teacher && game != null ? game.mysterySettings() : null,
                curriculum == null ? null : lessonName, state != CLOSED && game != null && mode == GameDeck.Mode.WORD_RACE ? raceView(teacher) : null, spaceOpen());
            if (state == CLOSED) {
                boolean ownsVictory = sessionId != null && (sessionId.equals(closedAdventureTeacher) || sessionId.equals(closedAdventureStudent));
                return new RoomView.Ended(info, endReason, ownsVictory ? closedAdventure : null);
            }
            boolean revealed = state == ROUND_REVEALED;
            boolean showAnswer = revealed && findRound == null && wheel == null;
            boolean playing = (state == ROUND_OPEN || revealed) && (adventure == null || adventure.inStation());
            GameDeck.Question question = playing && wheel == null ? question() : null;
            boolean includeChoiceWords = mode == GameDeck.Mode.WORD_RACE ? revealed : teacher || revealed || mode != GameDeck.Mode.LISTEN_PICTURE;
            RoomView.Round round = question != null
                ? question.view(roundId(), attemptId, questionIndex + 1, currentReview != null,
                    letterProgress.get(playerKey), lettersHint, revealed, includeChoiceWords) : null;
            if (playing && wheel != null) {
                var player = players.get(playerKey);
                round = new RoomView.Round(roundId(), attemptId, questionIndex + 1, List.of(), null, null, null,
                    null, null, false, null, null, null, wheel.view(teacher, player == null ? null : player.id(), clock.millis()));
            }
            if (playing && mode == GameDeck.Mode.GUESS_PICTURE) {
                boolean shareWord = teacher || revealed;
                long now = clock.millis();
                Participant speaker = mystery.buzzer == null ? null : players.get(mystery.buzzer);
                var mysteryClock = new RoomView.MysteryClock(mystery.phase(now), mystery.version, mystery.elapsed(now),
                    mystery.durationMs(), now, mystery.settings.auto() ? mystery.order : List.of(), List.copyOf(mystery.extra),
                    speaker == null ? null : speaker.name(), mystery.buzzer != null && mystery.buzzer.equals(playerKey));
                boolean answering = mysteryClock.self();
                boolean showOptions = answering && (mystery.canChoose() || mysteryClock.phase() == MysteryGame.Phase.FEEDBACK
                    || Boolean.TRUE.equals(mystery.selectionCorrect) && revealed && mystery.method != MysteryGame.Method.REVEALED);
                var mysteryResponse = new RoomView.MysteryResponse(mystery.settings.answerMode(), mystery.settings.answerCount(),
                    mystery.hint, showOptions ? mystery.options : null, teacher || showOptions ? mystery.selected : null,
                    teacher || showOptions ? mystery.selectionCorrect : null, teacher || revealed ? mystery.method : null,
                    (teacher || answering) && mystery.pendingOption != null);
                round = new RoomView.Round(roundId(), attemptId, questionIndex + 1, List.of(), null, null, null,
                    question.cluePicture(), null, false, null, new RoomView.Mystery(mystery.settings.gridSize(), mystery.board, mystery.opened(now),
                        mystery.retry, revealed ? mystery.phase(now) == MysteryGame.Phase.CORRECT : null, mysteryClock, mysteryResponse,
                        shareWord ? question.answerWord() : null,
                        shareWord ? question.answerMeaning() : null, shareWord ? question.answerPrompt() : null));
            }
            if (playing && findRound != null) {
                var settings = game.findSettings();
                boolean running = findRound.phase == FindObjects.Phase.RUNNING;
                String prompt = teacher || revealed || running && settings.mode() != FindObjects.Mode.LISTENING
                    ? question.answerWord() : null;
                String audio = running && !teacher && settings.mode() != FindObjects.Mode.READING ? question.answerWord() : null;
                Map<UUID, FindObjects.Progress> progress = null;
                if (teacher) {
                    progress = new LinkedHashMap<>();
                    for (var entry : players.entrySet()) {
                        var answer = findRound.progress.get(entry.getKey());
                        if (answer != null) progress.put(entry.getValue().id(), answer);
                    }
                }
                var self = findRound.progress.get(playerKey);
                var find = new FindObjects.View(findRound.question.scene(), settings.mode(), settings.revealMode(), findRound.phase,
                    prompt, audio, teacher ? question.answerMeaning() : null,
                    teacher || revealed || self != null && !self.awaiting() && Boolean.FALSE.equals(self.correct())
                        ? findRound.question.target() : null, self == null ? null : self.forStudent(), progress,
                    teacher ? List.copyOf(findRound.imageFailures) : null);
                round = new RoomView.Round(roundId(), attemptId, questionIndex + 1, List.of(), null, null, null,
                    null, null, false, null, null, find);
            }
            RoomView.Intro intro = state == INTRO ? introCard() : null;
            Participant speaker = state == ROUND_OPEN && speaking ? players.get(invitedSpeaker) : null;
            var completed = state == FINISHED ? completedGames.get(gameId) : null;
            var learning = completed == null ? null : completed.learning();
            if (teacher) {
                List<RoomView.Player> roster = players.entrySet().stream().map(entry -> {
                    Participant member = entry.getValue();
                    String selection = playing ? choices.get(entry.getKey()) : null;
                    Boolean mark = selection != null ? question.answer().equals(selection) : null;
                    String selectedWord = speaking || findRound != null || selection == null ? null : question.wordForChoice(selection);
                    var letters = spelling
                        ? puzzle.view(letterProgress.get(entry.getKey()), false, revealed) : null;
                    return new RoomView.Player(member.id(), member.avatar(), member.name(), speaking || findRound != null ? null : selection,
                        selectedWord, revealed && findRound == null ? mark : null, speaking && playing ? spokenReady.contains(entry.getKey()) : null,
                        speaking ? mark : null, letters, rewards.view(member.id()), savings(entry.getKey()));
                }).toList();
                var history = state == LOBBY || state == FINISHED ? completedGames.values().stream().map(CompletedGame::summary)
                    .filter(item -> item != null && !item.gameId().equals(gameId)).toList() : null;
                String prompt = question == null ? null : question.prompt();
                return new RoomView.Teacher(info, round, prompt,
                    showAnswer && !speaking ? question.answer() : null, roster, lessonName, intro,
                    showAnswer ? roundPassed : null, state == FINISHED ? report : null, history,
                    speaker == null ? null : speaker.id(), learning,
                    showAnswer && mystery == null && mode != GameDeck.Mode.WORD_RACE
                        ? new RoomView.RevealedCard(question.answerWord(), question.answerMeaning(), question.answerPrompt(), question.answerPicture())
                        : null, seatViews());
            }
            String selection = playing ? choices.get(playerKey) : null;
            Boolean correct = (showAnswer || speaking) && selection != null ? question.answer().equals(selection) : null;
            String spokenPrompt = state == ROUND_OPEN && (mode == GameDeck.Mode.LISTEN_PICTURE || mode == GameDeck.Mode.FARM)
                ? question.prompt() : null;
            List<RoomView.AvatarStatus> readiness = state == ROUND_OPEN && findRound == null && wheel == null ? players.entrySet().stream()
                .map(entry -> new RoomView.AvatarStatus(entry.getValue().id(), entry.getValue().avatar(),
                    spelling ? puzzle.complete(letterProgress.get(entry.getKey()))
                        : speaking ? spokenReady.contains(entry.getKey()) : choices.containsKey(entry.getKey())))
                .toList() : null;
            RoomView.Classroom classroom = state == LOBBY || state == FINISHED
                ? new RoomView.Classroom(participant.id(), players.values().stream()
                    .map(member -> new RoomView.Classmate(member.id(), member.avatar(), member.name())).toList())
                : null;
            return new RoomView.Child(info, round, participant.avatar(), participant.name(), speaking || findRound != null ? null : selection,
                spokenPrompt, showAnswer && !speaking ? question.answer() : null,
                showAnswer ? question.answerMeaning() : null,
                showAnswer ? question.answerPrompt() : null,
                showAnswer ? question.answerPicture() : null,
                showAnswer ? question.answerWord() : null, correct,
                state == LOBBY && seatOf(playerKey) == null ? AVATARS.stream().filter(avatar -> !avatar.equals(participant.avatar())).toList() : null,
                intro, readiness,
                speaking && playing ? spokenReady.contains(playerKey) : null,
                state == FINISHED && adventure == null ? (wheel == null ? results.forChild(playerKey, findPlan == null ? null : totalRounds)
                    : wheelChildResult(participant.id())) : null,
                classroom,
                speaker == null ? null : new RoomView.SpeakingTurn(speaker.name(), playerKey.equals(invitedSpeaker)),
                rewards.view(participant.id()), learning == null || !participant.id().equals(learning.studentId()) ? null : learning.gameplay(), savings(playerKey));
        }

        RoomView.ChildResult wheelChildResult(UUID player) {
            var summary = wheel.summary(player);
            return new RoomView.ChildResult(summary.counts().correct(), List.of(), null, summary);
        }
    }
}
