package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.CONFLICT;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;

final class LuckyWheel {
    enum Mode { PICTURE_CHALLENGE, WORD_CHALLENGE, FLASHCARD_REVIEW }
    enum Permission { TEACHER, PUPIL, BOTH }
    enum Phase { READY, SPINNING, CHALLENGE, REVIEWED }
    enum Mark { CORRECT, INCORRECT, COMPLETED, SKIPPED }
    enum Action { ASSIGN, UNLOCK_SPIN, LOCK_SPIN, SPIN, ASSESS }

    record Settings(Mode mode, Permission permission, Integer size, Boolean acceptFewer,
                    Boolean repeat, Integer turns, String prompt) {
        static Settings resolve(Settings input) {
            int size = input == null || input.size() == null ? 6 : input.size();
            boolean repeat = input != null && Boolean.TRUE.equals(input.repeat());
            Integer turns = repeat ? input.turns() : null;
            String prompt = input == null || input.prompt() == null ? "" : input.prompt().strip();
            if (!List.of(4, 6, 8, 10, 12).contains(size) || turns != null && (turns < 1 || turns > 60)
                || prompt.length() > 120 || prompt.lines().count() > 1) throw new RoomError(BAD_REQUEST, "WHEEL_SETTINGS");
            return new Settings(input == null || input.mode() == null ? Mode.WORD_CHALLENGE : input.mode(),
                input == null || input.permission() == null ? Permission.BOTH : input.permission(), size,
                input != null && Boolean.TRUE.equals(input.acceptFewer()),
                repeat, turns, prompt);
        }

        String question() {
            return !prompt.isEmpty() ? prompt : switch (mode) {
                case PICTURE_CHALLENGE -> "What's this?";
                case WORD_CHALLENGE -> "Can you read it?";
                case FLASHCARD_REVIEW -> "Can you say it?";
            };
        }
    }

    record Person(UUID id, String name) {}
    record Segment(UUID id, String word, Lesson.Picture picture, boolean used) {}
    record Spin(UUID id, UUID targetId, int index, long startedAt, long endsAt) {}
    record Answer(String word, String meaning, Lesson.Picture picture) {}
    record Progress(int selectedWords, int practicedWords, int totalWords, int assessedTurns, Map<UUID, Integer> pupilTurns) {}
    record View(UUID wheelId, Mode mode, Permission permission, Phase phase, List<Segment> segments,
                Person pupil, boolean self, boolean canSpin, boolean pupilSpinUnlocked,
                Spin spin, Mark mark, String prompt, Answer answer, long serverTime, Progress progress, UUID controlId) {}
    record Counts(int correct, int incorrect, int completed, int skipped) {}
    record PupilSummary(Person pupil, Counts counts) {}
    record Summary(int totalTurns, Counts counts, List<RoomView.Word> words, List<PupilSummary> pupils) {}
    private record CardKey(String word, String meaning, Lesson.Picture picture) {}
    record Usage(int appearanceCount, int selectedCount, int practicedCount) {}
    private static final class Item {
        final UUID id = UUID.randomUUID();
        final Lesson.Card card;
        int appearances;
        int selections;
        final Map<UUID, Integer> practice = new LinkedHashMap<>();

        Item(Lesson.Card card) { this.card = card; }
    }
    private record Group(UUID id, List<Item> items) {}
    private record Reviewed(Person pupil, Item item, Mark mark) {}

    static List<Lesson.Card> eligible(List<Lesson.Card> cards, Mode mode) {
        var words = new LinkedHashSet<CardKey>();
        return cards.stream().filter(card -> card.word() != null && !card.word().isBlank()
            && (mode == Mode.WORD_CHALLENGE || card.picture() != null && card.picture().kind() != Lesson.PictureKind.PLACEHOLDER)
            && words.add(new CardKey(LessonDecks.key(card.word()), LessonDecks.key(card.meaning() == null ? "" : card.meaning()),
                card.picture()))).toList();
    }

    static int validate(List<Lesson.Card> cards, Settings settings) {
        int count = eligible(cards, settings.mode()).size();
        if (count < 2) throw new RoomError(BAD_REQUEST, "WHEEL_NEEDS_WORDS");
        if (count < settings.size() && !settings.acceptFewer()) throw new RoomError(BAD_REQUEST, "WHEEL_CONFIRM_FEWER");
        return count;
    }

    final Settings settings;
    final int totalTurns;
    private final List<Item> items;
    private final Random random;
    private List<Group> groups = List.of();
    private final List<Reviewed> reviews = new ArrayList<>();
    private Group group;
    private int groupIndex;
    private int cycle;
    private Item lastSelected;
    private Spin spin;
    private Mark mark;
    private boolean pupilSpinUnlocked;
    private UUID controlId;
    Person pupil;

    LuckyWheel(List<Lesson.Card> cards, Settings settings) {
        this(cards, settings, new Random());
    }

    LuckyWheel(List<Lesson.Card> cards, Settings settings, Random random) {
        this.settings = settings;
        this.random = random;
        int count = validate(cards, settings);
        totalTurns = settings.repeat() && settings.turns() != null ? settings.turns() : count;
        items = eligible(cards, settings.mode()).stream().map(Item::new).toList();
    }

    private List<Group> plan(List<Item> order) {
        var batches = new ArrayList<Group>();
        for (int start = 0; start < order.size();) {
            int end = Math.min(order.size(), start + settings.size());
            if (order.size() - end == 1) end--;
            batches.add(new Group(UUID.randomUUID(), List.copyOf(order.subList(start, end))));
            start = end;
        }
        return batches;
    }

    View preview() {
        return view(true, null, 0, plan(items).getFirst());
    }

    void begin(Person nextPupil) {
        if (group == null || group.items().stream().noneMatch(this::available)) {
            if (group == null || ++groupIndex == groups.size()) {
                if (group != null) {
                    if (!settings.repeat()) throw new RoomError(CONFLICT, "INVALID_STATE");
                    cycle++;
                }
                var order = new ArrayList<>(items);
                Collections.shuffle(order, random);
                groups = plan(order);
                groupIndex = 0;
            }
            group = groups.get(groupIndex);
            group.items().forEach(item -> item.appearances++);
        }
        spin = null;
        mark = null;
        assign(nextPupil);
    }

    Phase phase(long now) {
        if (mark != null) return Phase.REVIEWED;
        if (spin == null) return Phase.READY;
        return now < spin.endsAt() ? Phase.SPINNING : Phase.CHALLENGE;
    }

    boolean canSpin(boolean teacher, UUID player) {
        return pupil != null && (teacher ? settings.permission() != Permission.PUPIL
            : settings.permission() != Permission.TEACHER && pupil.id().equals(player) && pupilSpinUnlocked);
    }

    void assign(Person nextPupil) {
        pupil = nextPupil;
        pupilSpinUnlocked = false;
        controlId = UUID.randomUUID();
    }

    void requireControl(UUID supplied) {
        if (!controlId.equals(supplied)) throw new RoomError(CONFLICT, "STALE_ATTEMPT");
    }

    boolean setPupilSpinUnlocked(boolean unlocked, long now) {
        if (phase(now) != Phase.READY || pupil == null || settings.permission() == Permission.TEACHER)
            throw new RoomError(CONFLICT, "INVALID_STATE");
        if (pupilSpinUnlocked == unlocked) return false;
        pupilSpinUnlocked = unlocked;
        controlId = UUID.randomUUID();
        return true;
    }

    boolean spin(long now, long duration) {
        if (spin != null) return false;
        if (pupil == null) throw new RoomError(CONFLICT, "WHEEL_PICK_PUPIL");
        var choices = group.items().stream().filter(this::available).toList();
        if (choices.size() > 1) choices = choices.stream().filter(item -> item != lastSelected).toList();
        int leastPractice = choices.stream().mapToInt(item -> item.practice.getOrDefault(pupil.id(), 0)).min().orElseThrow();
        var preferred = choices.stream().filter(item -> item.practice.getOrDefault(pupil.id(), 0) == leastPractice).toList();
        var selected = preferred.get(random.nextInt(preferred.size()));
        spin = new Spin(UUID.randomUUID(), selected.id, group.items().indexOf(selected), now, now + duration);
        pupilSpinUnlocked = false;
        selected.selections++;
        lastSelected = selected;
        return true;
    }

    private boolean available(Item item) {
        return item.selections == cycle;
    }

    boolean assess(Mark next, long now) {
        if (mark == next && next != null) return false;
        if (next == null || next == Mark.COMPLETED && settings.mode() != Mode.FLASHCARD_REVIEW)
            throw new RoomError(BAD_REQUEST, "WHEEL_SETTINGS");
        var phase = phase(now);
        if (phase == Phase.READY && next == Mark.SKIPPED) spin(now, 0);
        else if (phase != Phase.CHALLENGE) throw new RoomError(CONFLICT, "INVALID_STATE");
        mark = next;
        var item = selected();
        if (next != Mark.SKIPPED) item.practice.merge(pupil.id(), 1, Integer::sum);
        reviews.add(new Reviewed(pupil, item, next));
        return true;
    }

    private Item selected() {
        return group.items().get(spin.index());
    }

    boolean includesImage(String image) {
        if (settings.mode() == Mode.WORD_CHALLENGE) return wordRevealed() && matchesImage(selected().card.picture(), image);
        return group != null && group.items().stream().map(item -> item.card.picture()).anyMatch(picture ->
            matchesImage(picture, image));
    }

    private boolean wordRevealed() {
        return mark == Mark.CORRECT || mark == Mark.INCORRECT;
    }

    boolean answerVisibleToPupils() {
        return settings.mode() == Mode.WORD_CHALLENGE ? wordRevealed() : mark != null;
    }

    private static boolean matchesImage(Lesson.Picture picture, String image) {
        return picture != null && picture.kind() == Lesson.PictureKind.UPLOAD && picture.value().equals(image);
    }

    View view(boolean teacher, UUID player, long now) {
        return view(teacher, player, now, group);
    }

    private View view(boolean teacher, UUID player, long now, Group group) {
        var phase = phase(now);
        var segments = group.items().stream().map(item -> new Segment(item.id,
            settings.mode() == Mode.PICTURE_CHALLENGE ? null : item.card.word(),
            settings.mode() == Mode.WORD_CHALLENGE ? null : item.card.picture(),
            !available(item) && (spin == null || !spin.targetId().equals(item.id)))).toList();
        boolean wordMode = settings.mode() == Mode.WORD_CHALLENGE;
        var card = spin == null || !teacher && !answerVisibleToPupils() ? null : selected().card;
        var answer = card == null ? null : new Answer(card.word(), card.meaning(),
            wordMode && !wordRevealed() ? null : card.picture());
        return new View(group.id(), settings.mode(), settings.permission(), phase, segments, pupil,
            pupil != null && pupil.id().equals(player), phase == Phase.READY && canSpin(teacher, player),
            (teacher || pupil != null && pupil.id().equals(player)) && pupilSpinUnlocked,
            spin, mark, settings.question(), answer, now, teacher ? progress() : null,
            phase == Phase.READY && (teacher || pupil != null && pupil.id().equals(player)) ? controlId : null);
    }

    private Progress progress() {
        Map<UUID, Integer> turns = new LinkedHashMap<>();
        int practiced = 0;
        int selected = 0;
        for (var item : items) {
            if (!item.practice.isEmpty()) practiced++;
            if (item.selections > 0) selected++;
            item.practice.forEach((id, count) -> turns.merge(id, count, Integer::sum));
        }
        int assessed = turns.values().stream().mapToInt(Integer::intValue).sum();
        return new Progress(selected, practiced, items.size(), assessed, turns);
    }

    List<Usage> usage() {
        return items.stream().map(item -> new Usage(item.appearances, item.selections,
            item.practice.values().stream().mapToInt(Integer::intValue).sum())).toList();
    }

    Summary summary(UUID player) {
        var relevant = player == null ? reviews : reviews.stream()
            .filter(review -> review.pupil() != null && player.equals(review.pupil().id())).toList();
        Map<UUID, List<Reviewed>> byPupil = new LinkedHashMap<>();
        if (player == null) relevant.stream().filter(review -> review.pupil() != null).forEach(review ->
            byPupil.computeIfAbsent(review.pupil().id(), unused -> new ArrayList<>()).add(review));
        return new Summary(totalTurns, counts(relevant), relevant.stream().filter(entry -> entry.mark() != Mark.SKIPPED)
            .map(Reviewed::item).distinct().map(item -> new RoomView.Word(item.card.word(), item.card.meaning())).toList(),
            byPupil.values().stream().map(entries -> new PupilSummary(entries.getFirst().pupil(), counts(entries))).toList());
    }

    private Counts counts(List<Reviewed> entries) {
        int[] totals = new int[Mark.values().length];
        entries.forEach(review -> totals[review.mark().ordinal()]++);
        return new Counts(totals[0], totals[1], totals[2], totals[3]);
    }
}
