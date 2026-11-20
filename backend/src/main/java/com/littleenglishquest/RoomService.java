package com.littleenglishquest;

import static com.littleenglishquest.RoomView.State.*;
import static org.springframework.http.HttpStatus.*;

import com.littleenglishquest.RoomResults.Participant;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.LinkedHashMap;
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
        START, INTRO_NEXT, INTRO_PREV, SKIP_INTRO, RETRY, MARK, INVITE_SPEAKER, FINISH_SPEAKER,
        REVEAL, RELAY_HANDOFF, NEXT, SKIP_ROUND, KICK, CLOSE
    }
    record Changed(String code) {}
    record ReviewLesson(UUID id, String lessonName, List<Lesson.Card> cards) {}
    record GameSetup(GameDeck deck, String lessonName, boolean introduceWords, boolean autoReview) {}
    private record CompletedGame(RoomView.FinishedGame summary, ReviewLesson review) {}

    private static final int CAPACITY = 6;
    private static final int STAR_THRESHOLD_PERCENT = 50;
    private static final int ROUNDS_BEFORE_REVIEW = 2;
    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final Duration RETAIN_CLOSED = Duration.ofHours(2);
    private static final Duration EXTENSION = Duration.ofHours(1);
    private static final Duration MAX_EXTENSION = Duration.ofHours(2);
    private static final Duration MAX_PAUSE = Duration.ofMinutes(2);
    private static final Duration PAUSE_WITHOUT_TEACHER = Duration.ofSeconds(30);
    private static final List<String> AVATARS = List.of(
        "rabbit", "duck", "cow", "pig", "sheep", "chick", "horse", "goat");
    private final Map<String, Room> rooms = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();
    private final Clock clock;
    private final Duration lifetime;
    private final Duration previewTime;
    private final ApplicationEventPublisher events;

    RoomService(Clock clock, @Value("${quest.room-lifetime}") Duration lifetime,
                @Value("${quest.round-preview-time}") Duration previewTime,
                ApplicationEventPublisher events) {
        this.clock = clock;
        this.lifetime = lifetime;
        this.previewTime = previewTime;
        this.events = events;
    }

    RoomView create(String sessionId, GameDeck game) {
        return create(sessionId, game, null, null);
    }

    RoomView create(String sessionId, GameDeck game, String lessonName, String teacherName) {
        return create(sessionId, game, lessonName, teacherName, false);
    }

    RoomView create(String sessionId, GameDeck game, String lessonName, String teacherName, boolean introduceWords) {
        return create(sessionId, game, lessonName, teacherName, introduceWords, false);
    }

    RoomView create(String sessionId, GameDeck game, String lessonName, String teacherName,
                    boolean introduceWords, boolean autoReview) {
        String name = normalizeName(teacherName);
        Room room;
        do {
            StringBuilder code = new StringBuilder(8);
            for (int i = 0; i < 8; i++) {
                code.append(CODE_ALPHABET.charAt(random.nextInt(CODE_ALPHABET.length())));
            }
            room = new Room(code.toString(), sessionId, clock.instant().plus(lifetime), game, lessonName, name,
                introduceWords, autoReview, clock, previewTime);
        } while (rooms.putIfAbsent(room.code, room) != null);
        return snapshot(room.code, sessionId);
    }

    RoomView snapshot(String code, String sessionId) {
        return access(code, room -> room.view(sessionId));
    }

    RoomView heartbeat(String code, String sessionId) {
        return access(code, room -> {
            if (room.pauseExpiresAt != null && room.isTeacher(sessionId)) room.teacherSeenAt = clock.instant();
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
            Instant next = room.expiresAt.plus(EXTENSION);
            room.expiresAt = next.isAfter(room.maxExpiresAt) ? room.maxExpiresAt : next;
            room.revision++;
            return room.view(sessionId);
        });
    }

    void requireRoundImage(String code, String sessionId, UUID imageId) {
        access(code, room -> {
            room.requireActive();
            String playerKey = room.playerKeys.get(sessionId);
            boolean child = room.players.containsKey(playerKey);
            boolean allowed = room.state == FINISHED
                ? room.relay != null
                    ? (room.isTeacher(sessionId) || child) && room.relay.includesImage(imageId.toString())
                    : child && room.includesMissedImage(playerKey, imageId.toString())
                        || room.isTeacher(sessionId) && room.players.keySet().stream()
                            .anyMatch(player -> room.includesMissedImage(player, imageId.toString()))
                : (room.isTeacher(sessionId) || child) && room.includesImage(imageId.toString());
            if (!allowed) {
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
                room.screens.view(player.getKey(), player.getValue().id(), room.state, now)).toList();
        });
    }

    RoomView.ScreenPreview screen(String code, String sessionId, UUID playerId) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            String player = room.keyForPlayer(playerId.toString());
            return new RoomView.ScreenPreview(room.screens.view(player, playerId, room.state, clock.millis()),
                (RoomView.Child) room.view(room.sessionForKey(player)));
        });
    }

    void updateScreen(String code, String sessionId, UUID gameId, RoomView.ScreenPanel panel,
                      Boolean visible, Integer width, UUID shownHelpId) {
        access(code, room -> {
            room.requireActive();
            String player = room.requireChildKey(sessionId);
            room.requireGame(gameId);
            if (panel == null || visible == null || width == null || width < 1 || width > 16384) {
                throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
            }
            room.screens.update(player, clock.millis(), visible, width, RoomScreens.panelFor(room.state, panel), shownHelpId);
            return null;
        });
    }

    RoomView support(String code, String sessionId, UUID playerId, UUID gameId, RoomView.ScreenAction action) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            room.requireGame(gameId);
            if (action == null) throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
            String player = room.keyForPlayer(playerId.toString());
            room.screens.send(player, action, clock.millis());
            room.revision++;
            return room.view(sessionId);
        });
    }

    RoomView join(String code, String sessionId, String avatar, String name) {
        return access(code, room -> {
            room.requireActive();
            if (room.isTeacher(sessionId)) {
                throw new RoomError(FORBIDDEN, "TEACHER_SESSION");
            }
            if (room.players.containsKey(room.playerKeys.get(sessionId))) {
                return room.view(sessionId);
            }
            room.requireState(LOBBY, INTRO, ROUND_OPEN, ROUND_REVEALED);
            if (room.players.size() >= CAPACITY) {
                throw new RoomError(CONFLICT, "ROOM_FULL");
            }
            room.requireAvatar(avatar);
            String displayName = requirePlayerName(name);
            String player = room.playerKeys.computeIfAbsent(sessionId, unused -> UUID.randomUUID().toString());
            room.rememberPlayer(player, avatar, displayName, clock.instant());
            room.removedPlayers.remove(sessionId);
            room.refreshRelayRoles();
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
        return access(code, room -> {
            room.requireActive();
            if (room.isTeacher(sessionId)) throw new RoomError(FORBIDDEN, "TEACHER_SESSION");
            if (room.players.containsKey(room.playerKeys.get(sessionId))) {
                throw new RoomError(CONFLICT, "REJOIN_ALREADY_JOINED");
            }
            String player = room.rejoinCodes.redeem(rejoinCode, clock.instant());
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

    RoomView changeGame(String code, String sessionId, UUID gameId, Function<GameSetup, GameSetup> setup) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            room.requireState(LOBBY, FINISHED);
            room.requireGame(gameId);
            room.prepareGame(setup.apply(new GameSetup(room.game, room.lessonName, room.introduceWords, room.autoReview)));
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
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            if (gameId != null) room.requireGame(gameId);
            switch (command) {
                case START -> {
                    room.requireState(LOBBY);
                    if (room.relay != null && room.players.size() < 2) {
                        throw new RoomError(CONFLICT, "RELAY_NEEDS_PLAYERS");
                    }
                    if (room.players.isEmpty()) {
                        throw new RoomError(CONFLICT, "NO_PLAYERS");
                    }
                    if (room.introduceWords) {
                        room.showIntro(0);
                    } else {
                        room.open(0);
                    }
                }
                case INTRO_NEXT, INTRO_PREV, SKIP_INTRO -> {
                    room.requireState(INTRO);
                    if (attemptId != null && !room.introStepId.equals(attemptId)) {
                        throw new RoomError(CONFLICT, "STALE_ATTEMPT");
                    }
                    int next = room.introIndex + (command == Command.INTRO_PREV ? -1 : 1);
                    if (command == Command.SKIP_INTRO || next == room.game.introCards().size()) {
                        room.open(0);
                    } else if (next < 0) {
                        throw new RoomError(CONFLICT, "INVALID_STATE");
                    } else {
                        room.showIntro(next);
                    }
                }
                case RETRY -> {
                    room.requireStandardRound();
                    room.requireState(ROUND_OPEN, ROUND_REVEALED);
                    room.requireAttempt(roundId, attemptId);
                    room.open(room.questionIndex);
                }
                case MARK -> {
                    room.requireSpeakingRound(roundId, attemptId);
                    if (ok == null) throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
                    String target = room.keyForPlayer(player);
                    String mark = ok ? GameDeck.SPEAKING_SUCCESS : "spoken-try";
                    if (mark.equals(room.choices.put(target, mark))) return room.view(sessionId);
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
                    room.reveal();
                }
                case RELAY_HANDOFF -> {
                    room.requireState(ROUND_OPEN);
                    room.requireAttempt(roundId, attemptId);
                    if (room.relay == null) throw new RoomError(CONFLICT, "INVALID_STATE");
                    room.relay.handOff();
                }
                case NEXT, SKIP_ROUND -> {
                    if (command == Command.NEXT) {
                        room.requireState(ROUND_REVEALED);
                    } else {
                        room.requireState(ROUND_OPEN, ROUND_REVEALED);
                    }
                    room.requireAttempt(roundId, attemptId);
                    room.advance();
                }
                case KICK -> {
                    room.requireState(LOBBY, INTRO, ROUND_OPEN, ROUND_REVEALED);
                    String target = room.keyForPlayer(player);
                    room.players.remove(target);
                    room.screens.remove(target);
                    room.choices.remove(target);
                    room.spokenReady.remove(target);
                    if (target.equals(room.invitedSpeaker)) room.invitedSpeaker = null;
                    room.rejoinCodes.remove(target);
                    room.removedPlayers.add(room.sessionForKey(target));
                    room.refreshRelayRoles();
                }
                case CLOSE -> room.end("ROOM_CLOSED", clock.instant());
            }
            if (command != Command.CLOSE) {
                room.revision++;
            }
            return room.view(sessionId);
        });
    }

    RoomView choose(String code, String sessionId, String roundId, UUID attemptId, String choice) {
        return access(code, room -> {
            room.requireActive();
            String player = room.requireChildKey(sessionId);
            if (room.pauseExpiresAt != null) throw new RoomError(CONFLICT, "TEACHER_SPEAKING");
            if (room.state == INTRO || room.mode == GameDeck.Mode.SAY_IT) {
                throw new RoomError(CONFLICT, "INVALID_STATE");
            }
            room.requireAttempt(roundId, attemptId);
            if (room.relay != null) {
                room.requireState(ROUND_OPEN, ROUND_REVEALED);
                if (room.state == ROUND_OPEN) room.requireChoiceWindow();
                if (room.relay.choose(player, choice, room.question())) {
                    if (room.relay.placementComplete()) {
                        room.starredRounds.add(room.questionIndex);
                        room.choicesOpenAt = null;
                        room.state = ROUND_REVEALED;
                    }
                    room.revision++;
                }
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
            room.recordChoice(player, choice);
            room.revision++;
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
            if (completed == null) throw new RoomError(NOT_FOUND, "REPORT_NOT_FOUND");
            if (completed.review().cards().isEmpty()) {
                throw new RoomError(CONFLICT, "NO_HARD_WORDS");
            }
            return completed.review();
        });
    }

    private <T> T access(String code, Function<Room, T> action) {
        Room room = rooms.get(code.toUpperCase(Locale.ROOT));
        if (room == null) {
            throw new RoomError(NOT_FOUND, "ROOM_NOT_FOUND");
        }
        return access(room, action);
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
        rooms.forEach((code, entry) -> access(entry, room -> {
            if (room.purgeAt != null && !now.isBefore(room.purgeAt)) {
                rooms.remove(code, room);
            }
            return null;
        }));
    }

    private record ScheduledRound(int cardIndex, GameDeck.Question question, boolean review) {}

    private static final class Room {
        final String code;
        Instant expiresAt;
        final Instant maxExpiresAt;
        // Room state is keyed by seat. Changing browsers only updates this session binding.
        final Map<String, String> playerKeys = new LinkedHashMap<>();
        final Map<String, Participant> players = new LinkedHashMap<>();
        final Map<String, String> choices = new LinkedHashMap<>();
        final Set<String> spokenReady = new LinkedHashSet<>();
        String invitedSpeaker;
        final Set<String> removedPlayers = new LinkedHashSet<>();
        final Set<Integer> starredRounds = new LinkedHashSet<>();
        final Set<Integer> difficultCards = new LinkedHashSet<>();
        final RoomResults results = new RoomResults();
        final RoomScreens screens = new RoomScreens();
        final RoomRejoinCodes rejoinCodes = new RoomRejoinCodes();
        final Map<UUID, CompletedGame> completedGames = new LinkedHashMap<>();
        final List<ScheduledRound> rounds = new ArrayList<>();
        GameDeck.Mode mode;
        final Clock clock;
        final Duration previewTime;
        int totalRounds;
        boolean introduceWords;
        boolean autoReview;
        UUID gameId;
        GameDeck game;
        String teacher;
        String teacherName;
        String lessonName;
        RoomView.State state = LOBBY;
        boolean showReadingPrompt = true;
        boolean roundPassed;
        long revision = 1;
        int questionIndex = -1;
        int attemptNumber;
        UUID attemptId;
        int introIndex;
        UUID introStepId;
        String endReason;
        Instant purgeAt;
        RoomView.Report report;
        Instant choicesOpenAt;
        Instant pauseExpiresAt;
        Instant teacherSeenAt;
        long pauseVersion;
        RoomRelay relay;

        Room(String code, String teacher, Instant expiresAt, GameDeck game, String lessonName, String teacherName,
             boolean introduceWords, boolean autoReview, Clock clock, Duration previewTime) {
            this.code = code;
            this.teacher = teacher;
            this.expiresAt = expiresAt;
            this.maxExpiresAt = expiresAt.plus(MAX_EXTENSION);
            this.clock = clock;
            this.previewTime = previewTime;
            this.teacherName = teacherName;
            prepareGame(new GameSetup(game, lessonName, introduceWords, autoReview));
        }

        void prepareGame(GameSetup setup) {
            game = setup.deck();
            mode = game.mode();
            relay = mode == GameDeck.Mode.RELAY ? new RoomRelay(game) : null;
            gameId = UUID.randomUUID();
            lessonName = setup.lessonName();
            introduceWords = setup.introduceWords();
            autoReview = relay == null && setup.autoReview();
            rounds.clear();
            for (int i = 0; i < game.questions().size(); i++) {
                rounds.add(new ScheduledRound(i, game.questions().get(i), false));
            }
            totalRounds = rounds.size();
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
            spokenReady.clear();
            invitedSpeaker = null;
            starredRounds.clear();
            difficultCards.clear();
            results.reset(players);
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

        void recordChoice(String sessionId, String choice) {
            var current = rounds.get(questionIndex);
            var question = current.question();
            String word = question.wordForChoice(choice);
            boolean correct = question.answer().equals(choice);
            var missed = correct ? null : new RoomView.MissedQuestion(questionIndex + 1, switch (mode) {
                case MEANING_WORD, SENTENCE_FRAME -> question.clue();
                case PICTURE_WORD -> null;
                default -> question.prompt();
            }, question.cluePicture(), mode == GameDeck.Mode.SAY_IT ? null : word,
                mode == GameDeck.Mode.TRUE_FALSE ? question.answer() : question.answerWord());
            results.record(sessionId, new RoomResults.Attempt(questionIndex + 1, attemptNumber,
                current.cardIndex(), word, correct, missed));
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
            return rounds.get(questionIndex).question();
        }

        String roundId() {
            return "round-" + (questionIndex + 1);
        }

        void showIntro(int index) {
            clearPause();
            introIndex = index;
            introStepId = UUID.randomUUID();
            state = INTRO;
        }

        boolean includesImage(String id) {
            if (state == INTRO) {
                Lesson.Picture picture = game.introCards().get(introIndex).picture();
                return picture != null && picture.kind() == Lesson.PictureKind.UPLOAD && picture.value().equals(id);
            }
            return (state == ROUND_OPEN || state == ROUND_REVEALED) &&
                (question().includesImage(id, state == ROUND_REVEALED) || relay != null && relay.includesImage(id));
        }

        RoomView.Intro introCard() {
            Lesson.Card card = game.introCards().get(introIndex);
            return new RoomView.Intro(introIndex + 1, game.introCards().size(), introStepId, card.word(),
                card.meaning(), card.picture());
        }

        void open(int index) {
            clearPause();
            attemptNumber = questionIndex == index ? attemptNumber + 1 : 1;
            questionIndex = index;
            attemptId = UUID.randomUUID();
            choices.clear();
            spokenReady.clear();
            invitedSpeaker = null;
            choicesOpenAt = mode == GameDeck.Mode.SAY_IT ? null : clock.instant().plus(previewTime);
            if (relay != null) relay.begin(index, players);
            state = ROUND_OPEN;
        }

        void refreshRelayRoles() {
            if (relay != null && state == ROUND_OPEN && relay.needsRoles(players)) open(questionIndex);
        }

        void requireStandardRound() {
            if (relay != null) throw new RoomError(CONFLICT, "INVALID_STATE");
        }

        void advance() {
            clearPause();
            invitedSpeaker = null;
            int next = questionIndex + 1;
            if (next < totalRounds) {
                open(next);
            } else {
                choicesOpenAt = null;
                state = FINISHED;
                if (relay != null) return;
                report = results.summarize(game.cards(), difficultCards, totalRounds);
                String title = lessonName != null ? lessonName : mode == GameDeck.Mode.FARM ? "Farm Animals" : "Bài từ vựng";
                var cardsByWord = new LinkedHashMap<String, Lesson.Card>();
                game.cards().forEach(card -> cardsByWord.put(card.word(), card));
                var reviewCards = report.hardWords().stream().map(item -> cardsByWord.get(item.term().word())).toList();
                var summary = new RoomView.FinishedGame(gameId, title, clock.instant(), report);
                completedGames.put(gameId, new CompletedGame(summary, new ReviewLesson(gameId, title, reviewCards)));
            }
        }

        void requireChoiceWindow() {
            if (clock.instant().isBefore(choicesOpenAt)) throw new RoomError(CONFLICT, "ROUND_NOT_READY");
        }

        void reveal() {
            clearPause();
            invitedSpeaker = null;
            if (mode == GameDeck.Mode.SAY_IT) choices.forEach(this::recordChoice);
            long correct = choices.values().stream().filter(question().answer()::equals).count();
            int needed = Math.ceilDiv(players.size() * STAR_THRESHOLD_PERCENT, 100);
            roundPassed = needed > 0 && correct >= needed;
            if (roundPassed) {
                starredRounds.add(questionIndex);
            } else {
                int cardIndex = rounds.get(questionIndex).cardIndex();
                if (difficultCards.add(cardIndex) && autoReview) {
                    int position = Math.min(questionIndex + 1 + ROUNDS_BEFORE_REVIEW, rounds.size());
                    rounds.add(position, new ScheduledRound(cardIndex, game.review(cardIndex), true));
                    totalRounds = rounds.size();
                }
            }
            choicesOpenAt = null;
            state = ROUND_REVEALED;
        }

        void expire(Instant now) {
            if (state != CLOSED && !now.isBefore(expiresAt)) {
                end("ROOM_EXPIRED", now);
            } else if (pauseExpiresAt != null && (!now.isBefore(pauseExpiresAt)
                    || !now.isBefore(teacherSeenAt.plus(PAUSE_WITHOUT_TEACHER)))) {
                clearPause();
                revision++;
            }
        }

        boolean canPause() {
            return state == INTRO || state == ROUND_OPEN && mode != GameDeck.Mode.SAY_IT && relay == null;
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
            clearPause();
            invitedSpeaker = null;
            state = CLOSED;
            endReason = reason;
            purgeAt = now.plus(RETAIN_CLOSED);
            teacher = null;
            teacherName = null;
            lessonName = null;
            game = null;
            relay = null;
            rounds.clear();
            playerKeys.clear();
            players.clear();
            choices.clear();
            spokenReady.clear();
            removedPlayers.clear();
            results.clear();
            screens.clear();
            rejoinCodes.clear();
            completedGames.clear();
            report = null;
            questionIndex = -1;
            attemptId = null;
            starredRounds.clear();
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

        RoomView view(String sessionId) {
            boolean speaking = mode == GameDeck.Mode.SAY_IT;
            RoomView.RoundTiming timing = state == ROUND_OPEN && choicesOpenAt != null
                ? new RoomView.RoundTiming(clock.millis(), choicesOpenAt.toEpochMilli())
                : null;
            RoomView.RoomInfo info = new RoomView.RoomInfo(code, gameId, state, revision, starredRounds.size(), mode, totalRounds,
                teacherName, speaking ? spokenReady.size() : choices.size(), players.size(), showReadingPrompt, autoReview, timing,
                expiresAt, canExtend(), pauseExpiresAt != null, pauseVersion);
            if (state == CLOSED) {
                return new RoomView.Ended(info, endReason);
            }
            boolean revealed = state == ROUND_REVEALED;
            boolean showAnswer = revealed && relay == null;
            boolean playing = state == ROUND_OPEN || revealed;
            GameDeck.Question question = playing ? question() : null;
            RoomView.Round round = playing
                ? question.view(roundId(), attemptId, questionIndex + 1, rounds.get(questionIndex).review()) : null;
            RoomView.Intro intro = state == INTRO ? introCard() : null;
            String playerKey = playerKeys.get(sessionId);
            var relayView = relay != null && (playing || state == FINISHED) ? relay.view(players, playerKey) : null;
            Participant speaker = state == ROUND_OPEN && speaking ? players.get(invitedSpeaker) : null;
            if (isTeacher(sessionId)) {
                List<RoomView.Player> roster = players.entrySet().stream().map(entry -> {
                    Participant participant = entry.getValue();
                    String selection = playing ? choices.get(entry.getKey()) : null;
                    Boolean mark = selection != null ? question.answer().equals(selection) : null;
                    String selectedWord = speaking || selection == null ? null : question.wordForChoice(selection);
                    return new RoomView.Player(participant.id(), participant.avatar(), participant.name(), speaking ? null : selection,
                        selectedWord, revealed ? mark : null, speaking && playing ? spokenReady.contains(entry.getKey()) : null,
                        speaking ? mark : null);
                }).toList();
                var history = state == LOBBY || state == FINISHED ? completedGames.values().stream().map(CompletedGame::summary)
                    .filter(item -> !item.gameId().equals(gameId)).toList() : null;
                String prompt = !playing ? null : relay == null ? question.prompt() : relay.prompt(question);
                return new RoomView.Teacher(info, round, prompt,
                    showAnswer && !speaking ? question.answer() : null, roster, lessonName, intro,
                    showAnswer ? roundPassed : null, state == FINISHED ? report : null, history, relayView,
                    speaker == null ? null : speaker.id());
            }
            Participant participant = players.get(playerKey);
            if (participant != null) {
                String selection = playing ? choices.get(playerKey) : null;
                Boolean correct = showAnswer && selection != null ? question.answer().equals(selection) : null;
                String spokenPrompt = state == ROUND_OPEN && (mode == GameDeck.Mode.LISTEN_PICTURE || mode == GameDeck.Mode.FARM)
                    ? question.prompt() : null;
                List<RoomView.AvatarStatus> readiness = state == ROUND_OPEN && relay == null ? players.entrySet().stream()
                    .map(entry -> new RoomView.AvatarStatus(entry.getValue().id(), entry.getValue().avatar(),
                        speaking ? spokenReady.contains(entry.getKey()) : choices.containsKey(entry.getKey())))
                    .toList() : null;
                RoomView.Classroom classroom = state == LOBBY || state == FINISHED
                    ? new RoomView.Classroom(participant.id(), players.values().stream()
                        .map(member -> new RoomView.Classmate(member.id(), member.avatar(), member.name())).toList())
                    : null;
                return new RoomView.Child(info, round, participant.avatar(), participant.name(), speaking ? null : selection,
                    spokenPrompt, showAnswer && !speaking ? question.answer() : null,
                    showAnswer ? question.answerMeaning() : null,
                    showAnswer ? question.answerPrompt() : null,
                    showAnswer ? question.answerPicture() : null,
                    showAnswer ? question.answerWord() : null, correct,
                    state == LOBBY ? AVATARS.stream().filter(avatar -> !avatar.equals(participant.avatar())).toList() : null,
                    intro, readiness,
                    speaking && playing ? spokenReady.contains(playerKey) : null,
                    state == FINISHED && relay == null ? results.forChild(playerKey) : null, relayView,
                    screens.pendingHelp(playerKey, clock.millis()), classroom,
                    speaker == null ? null : new RoomView.SpeakingTurn(speaker.name(), playerKey.equals(invitedSpeaker)));
            }
            if (state == FINISHED) {
                return new RoomView.Guest(info, List.of(), players.size() >= CAPACITY, "ROOM_FINISHED");
            }
            return new RoomView.Guest(info, AVATARS, players.size() >= CAPACITY,
                removedPlayers.contains(sessionId) ? "PLAYER_REMOVED" : null);
        }
    }
}
