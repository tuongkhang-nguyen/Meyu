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
    enum Command { START, INTRO_NEXT, INTRO_PREV, SKIP_INTRO, RETRY, MARK, REVEAL, NEXT, KICK, CLOSE }
    record Changed(String code) {}
    record ReviewLesson(UUID id, String lessonName, List<Lesson.Card> cards) {}

    private static final int CAPACITY = 6;
    private static final int STAR_THRESHOLD_PERCENT = 50;
    private static final int ROUNDS_BEFORE_REVIEW = 2;
    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final Duration RETAIN_CLOSED = Duration.ofHours(2);
    private static final List<String> AVATARS = List.of(
        "rabbit", "duck", "cow", "pig", "sheep", "chick", "horse", "goat");
    private final Map<String, Room> rooms = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();
    private final Clock clock;
    private final Duration lifetime;
    private final ApplicationEventPublisher events;

    RoomService(Clock clock, @Value("${quest.room-lifetime}") Duration lifetime,
                ApplicationEventPublisher events) {
        this.clock = clock;
        this.lifetime = lifetime;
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
                introduceWords, autoReview);
        } while (rooms.putIfAbsent(room.code, room) != null);
        return snapshot(room.code, sessionId);
    }

    RoomView snapshot(String code, String sessionId) {
        return access(code, room -> room.view(sessionId));
    }

    void requireRoundImage(String code, String sessionId, UUID imageId) {
        access(code, room -> {
            room.requireActive();
            if ((!room.isTeacher(sessionId) && !room.players.containsKey(sessionId)) || !room.includesImage(imageId.toString())) {
                throw new RoomError(NOT_FOUND, "IMAGE_NOT_FOUND");
            }
            return null;
        });
    }

    RoomView join(String code, String sessionId, String avatar) {
        return join(code, sessionId, avatar, null);
    }

    RoomView join(String code, String sessionId, String avatar, String name) {
        return access(code, room -> {
            room.requireActive();
            if (room.isTeacher(sessionId)) {
                throw new RoomError(FORBIDDEN, "TEACHER_SESSION");
            }
            if (room.players.containsKey(sessionId)) {
                return room.view(sessionId);
            }
            room.requireState(LOBBY, INTRO, ROUND_OPEN, ROUND_REVEALED);
            if (room.players.size() >= CAPACITY) {
                throw new RoomError(CONFLICT, "ROOM_FULL");
            }
            room.requireFreeAvatar(avatar);
            room.rememberPlayer(sessionId, avatar, optionalName(name), clock.instant());
            room.removedPlayers.remove(sessionId);
            room.revision++;
            return room.view(sessionId);
        });
    }

    RoomView changeAvatar(String code, String sessionId, String avatar) {
        return access(code, room -> {
            room.requireActive();
            Participant player = room.requireChild(sessionId);
            room.requireState(LOBBY);
            if (!player.avatar().equals(avatar)) {
                room.requireFreeAvatar(avatar);
                room.rememberPlayer(sessionId, avatar, player.name(), player.joinedAt());
                room.revision++;
            }
            return room.view(sessionId);
        });
    }

    RoomView rename(String code, String sessionId, String avatar, String name) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            room.requireState(LOBBY, INTRO, ROUND_OPEN, ROUND_REVEALED);
            room.renamePlayer(room.sessionForAvatar(avatar), name);
            return room.view(sessionId);
        });
    }

    RoomView setOwnName(String code, String sessionId, String name) {
        return access(code, room -> {
            room.requireActive();
            room.requireChild(sessionId);
            room.requireState(LOBBY);
            room.renamePlayer(sessionId, name);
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

    private static String optionalName(String name) {
        if (name == null || name.codePoints().allMatch(cp -> Character.isWhitespace(cp) || Character.isSpaceChar(cp))) {
            return null;
        }
        return normalizeName(name);
    }

    static String normalizeName(String name) {
        if (name == null) {
            return null;
        }
        String displayName = name.strip();
        if (displayName.length() > 32 ||
            displayName.codePoints().allMatch(cp -> Character.isSpaceChar(cp) || Character.isWhitespace(cp)
                || Character.getType(cp) == Character.FORMAT) ||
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

    RoomView command(String code, String sessionId, Command command, String roundId, UUID attemptId, String avatar, Boolean ok) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            switch (command) {
                case START -> {
                    room.requireState(LOBBY);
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
                    room.requireState(ROUND_OPEN, ROUND_REVEALED);
                    room.requireAttempt(roundId, attemptId);
                    room.open(room.questionIndex);
                }
                case MARK -> {
                    room.requireSpeakingRound(roundId, attemptId);
                    if (ok == null) throw new RoomError(BAD_REQUEST, "INVALID_REQUEST");
                    String target = room.sessionForAvatar(avatar);
                    String mark = ok ? GameDeck.SPEAKING_SUCCESS : "spoken-try";
                    if (mark.equals(room.choices.put(target, mark))) return room.view(sessionId);
                }
                case REVEAL -> {
                    room.requireState(ROUND_OPEN, ROUND_REVEALED);
                    room.requireAttempt(roundId, attemptId);
                    if (room.state == ROUND_REVEALED) {
                        return room.view(sessionId);
                    }
                    room.reveal();
                }
                case NEXT -> {
                    room.requireState(ROUND_REVEALED);
                    room.requireAttempt(roundId, attemptId);
                    int next = room.questionIndex + 1;
                    if (next == room.totalRounds) {
                        room.finish();
                    } else {
                        room.open(next);
                    }
                }
                case KICK -> {
                    room.requireState(LOBBY, INTRO, ROUND_OPEN, ROUND_REVEALED);
                    String target = room.sessionForAvatar(avatar);
                    room.players.remove(target);
                    room.choices.remove(target);
                    room.spokenReady.remove(target);
                    room.removedPlayers.add(target);
                    room.revealIfEveryoneChose();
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
            room.requireChild(sessionId);
            if (room.state == INTRO || room.mode == GameDeck.Mode.SAY_IT) {
                throw new RoomError(CONFLICT, "INVALID_STATE");
            }
            room.requireAttempt(roundId, attemptId);
            String existing = room.choices.get(sessionId);
            if (existing != null) {
                if (existing.equals(choice)) {
                    return room.view(sessionId);
                }
                throw new RoomError(CONFLICT, "ALREADY_CHOSEN");
            }
            room.requireState(ROUND_OPEN);
            if (!room.question().options().contains(Objects.toString(choice, ""))) {
                throw new RoomError(BAD_REQUEST, "INVALID_CHOICE");
            }
            room.choices.put(sessionId, choice);
            room.recordChoice(sessionId, choice);
            room.revealIfEveryoneChose();
            room.revision++;
            return room.view(sessionId);
        });
    }

    RoomView spoken(String code, String sessionId, String roundId, UUID attemptId) {
        return access(code, room -> {
            room.requireActive();
            room.requireChild(sessionId);
            room.requireSpeakingRound(roundId, attemptId);
            if (room.spokenReady.add(sessionId)) room.revision++;
            return room.view(sessionId);
        });
    }

    ReviewLesson reviewLesson(String code, String sessionId) {
        return access(code, room -> {
            room.requireActive();
            room.requireTeacher(sessionId);
            room.requireState(FINISHED);
            if (room.report.hardWords().isEmpty()) {
                throw new RoomError(CONFLICT, "NO_HARD_WORDS");
            }
            var cardsByWord = new LinkedHashMap<String, Lesson.Card>();
            room.game.cards().forEach(card -> cardsByWord.put(card.word(), card));
            var cards = room.report.hardWords().stream().map(item -> cardsByWord.get(item.term().word())).toList();
            String name = room.lessonName != null ? room.lessonName :
                room.mode == GameDeck.Mode.FARM ? "Farm Animals" : "Bài từ vựng";
            return new ReviewLesson(room.reviewLessonId, name, cards);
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
                    room.expire(clock.instant());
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

    @Scheduled(fixedDelay = 1000)
    void expireRooms() {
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
        final Instant expiresAt;
        final Map<String, Participant> players = new LinkedHashMap<>();
        final Map<String, String> choices = new LinkedHashMap<>();
        final Set<String> spokenReady = new LinkedHashSet<>();
        final Set<String> removedPlayers = new LinkedHashSet<>();
        final Set<Integer> starredRounds = new LinkedHashSet<>();
        final Set<Integer> difficultCards = new LinkedHashSet<>();
        final RoomResults results = new RoomResults();
        final UUID reviewLessonId = UUID.randomUUID();
        final List<ScheduledRound> rounds = new ArrayList<>();
        final GameDeck.Mode mode;
        int totalRounds;
        final boolean introduceWords;
        final boolean autoReview;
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

        Room(String code, String teacher, Instant expiresAt, GameDeck game, String lessonName, String teacherName,
             boolean introduceWords, boolean autoReview) {
            this.code = code;
            this.teacher = teacher;
            this.expiresAt = expiresAt;
            this.game = game;
            this.mode = game.mode();
            for (int i = 0; i < game.questions().size(); i++) {
                rounds.add(new ScheduledRound(i, game.questions().get(i), false));
            }
            this.totalRounds = rounds.size();
            this.lessonName = lessonName;
            this.teacherName = teacherName;
            this.introduceWords = introduceWords;
            this.autoReview = autoReview;
        }

        boolean isTeacher(String sessionId) {
            return teacher != null && teacher.equals(sessionId);
        }

        void requireTeacher(String sessionId) {
            if (!isTeacher(sessionId)) {
                throw new RoomError(FORBIDDEN, "TEACHER_ONLY");
            }
        }

        Participant requireChild(String sessionId) {
            Participant player = players.get(sessionId);
            if (player == null) {
                throw new RoomError(FORBIDDEN, "CHILD_ONLY");
            }
            return player;
        }

        void renamePlayer(String target, String name) {
            Participant player = players.get(target);
            String displayName = optionalName(name);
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
            results.record(sessionId, new RoomResults.Attempt(questionIndex + 1, attemptNumber,
                current.cardIndex(), question.wordForChoice(choice), question.answer().equals(choice)));
        }

        String sessionForAvatar(String avatar) {
            return players.entrySet().stream().filter(entry -> entry.getValue().avatar().equals(avatar))
                .map(Map.Entry::getKey).findFirst()
                .orElseThrow(() -> new RoomError(NOT_FOUND, "PLAYER_NOT_FOUND"));
        }

        boolean hasAvatar(String avatar) {
            return players.values().stream().anyMatch(participant -> participant.avatar().equals(avatar));
        }

        void requireFreeAvatar(String avatar) {
            if (!AVATARS.contains(Objects.toString(avatar, ""))) {
                throw new RoomError(BAD_REQUEST, "INVALID_AVATAR");
            }
            if (hasAvatar(avatar)) {
                throw new RoomError(CONFLICT, "AVATAR_TAKEN");
            }
        }

        List<String> availableAvatars() {
            return AVATARS.stream().filter(avatar -> !hasAvatar(avatar)).toList();
        }

        GameDeck.Question question() {
            return rounds.get(questionIndex).question();
        }

        String roundId() {
            return "round-" + (questionIndex + 1);
        }

        void showIntro(int index) {
            introIndex = index;
            introStepId = UUID.randomUUID();
            state = INTRO;
        }

        boolean includesImage(String id) {
            if (state == INTRO) {
                Lesson.Picture picture = game.introCards().get(introIndex).picture();
                return picture != null && picture.kind() == Lesson.PictureKind.UPLOAD && picture.value().equals(id);
            }
            return (state == ROUND_OPEN || state == ROUND_REVEALED) && question().includesImage(id, state == ROUND_REVEALED);
        }

        RoomView.Intro introCard() {
            Lesson.Card card = game.introCards().get(introIndex);
            return new RoomView.Intro(introIndex + 1, game.introCards().size(), introStepId, card.word(),
                card.meaning(), card.picture());
        }

        void open(int index) {
            attemptNumber = questionIndex == index ? attemptNumber + 1 : 1;
            questionIndex = index;
            attemptId = UUID.randomUUID();
            choices.clear();
            spokenReady.clear();
            state = ROUND_OPEN;
        }

        void finish() {
            report = results.summarize(game.cards(), difficultCards);
            state = FINISHED;
        }

        void revealIfEveryoneChose() {
            if (mode != GameDeck.Mode.SAY_IT && state == ROUND_OPEN && choices.size() == players.size()) {
                reveal();
            }
        }

        void reveal() {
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
            state = ROUND_REVEALED;
        }

        void expire(Instant now) {
            if (state != CLOSED && !now.isBefore(expiresAt)) {
                end("ROOM_EXPIRED", now);
            }
        }

        void end(String reason, Instant now) {
            state = CLOSED;
            endReason = reason;
            purgeAt = now.plus(RETAIN_CLOSED);
            teacher = null;
            teacherName = null;
            lessonName = null;
            game = null;
            rounds.clear();
            players.clear();
            choices.clear();
            spokenReady.clear();
            removedPlayers.clear();
            results.clear();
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
            RoomView.RoomInfo info = new RoomView.RoomInfo(code, state, revision, starredRounds.size(), mode, totalRounds,
                teacherName, speaking ? spokenReady.size() : choices.size(), players.size(), showReadingPrompt, autoReview);
            if (state == CLOSED) {
                return new RoomView.Ended(info, endReason);
            }
            boolean revealed = state == ROUND_REVEALED;
            boolean playing = state == ROUND_OPEN || revealed;
            GameDeck.Question question = playing ? question() : null;
            RoomView.Round round = playing
                ? question.view(roundId(), attemptId, questionIndex + 1, rounds.get(questionIndex).review()) : null;
            RoomView.Intro intro = state == INTRO ? introCard() : null;
            if (isTeacher(sessionId)) {
                List<RoomView.Player> roster = players.entrySet().stream().map(entry -> {
                    Participant participant = entry.getValue();
                    String selection = playing ? choices.get(entry.getKey()) : null;
                    Boolean mark = selection != null ? question.answer().equals(selection) : null;
                    String selectedWord = speaking || selection == null ? null : question.wordForChoice(selection);
                    return new RoomView.Player(participant.avatar(), participant.name(), speaking ? null : selection,
                        selectedWord, revealed ? mark : null, speaking && playing ? spokenReady.contains(entry.getKey()) : null,
                        speaking ? mark : null);
                }).toList();
                return new RoomView.Teacher(info, round, playing ? question.prompt() : null,
                    revealed && !speaking ? question.answer() : null, roster, lessonName, intro, revealed ? roundPassed : null,
                    state == FINISHED ? report : null);
            }
            Participant participant = players.get(sessionId);
            if (participant != null) {
                String selection = playing ? choices.get(sessionId) : null;
                Boolean correct = revealed && selection != null ? question.answer().equals(selection) : null;
                String spokenPrompt = state == ROUND_OPEN && (mode == GameDeck.Mode.LISTEN_PICTURE || mode == GameDeck.Mode.FARM)
                    ? question.prompt() : null;
                List<RoomView.AvatarStatus> readiness = state == ROUND_OPEN ? players.entrySet().stream()
                    .map(entry -> new RoomView.AvatarStatus(entry.getValue().avatar(),
                        speaking ? spokenReady.contains(entry.getKey()) : choices.containsKey(entry.getKey())))
                    .toList() : null;
                return new RoomView.Child(info, round, participant.avatar(), participant.name(), speaking ? null : selection,
                    spokenPrompt, revealed && !speaking ? question.answer() : null,
                    revealed ? question.answerMeaning() : null,
                    revealed ? question.answerPrompt() : null,
                    revealed ? question.answerPicture() : null,
                    revealed ? question.answerWord() : null, correct, state == LOBBY ? availableAvatars() : null, intro, readiness,
                    speaking && playing ? spokenReady.contains(sessionId) : null);
            }
            if (state == FINISHED) {
                return new RoomView.Ended(info, "ROOM_FINISHED");
            }
            return new RoomView.Guest(info, availableAvatars(), players.size() >= CAPACITY,
                removedPlayers.contains(sessionId) ? "PLAYER_REMOVED" : null);
        }
    }
}
