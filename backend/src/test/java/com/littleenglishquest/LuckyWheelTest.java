package com.littleenglishquest;

import static com.littleenglishquest.LuckyWheel.Mark.*;
import static com.littleenglishquest.LuckyWheel.Mode.*;
import static com.littleenglishquest.LuckyWheel.Permission.*;
import static org.junit.jupiter.api.Assertions.*;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class LuckyWheelTest {
    private final LuckyWheel.Person an = new LuckyWheel.Person(UUID.randomUUID(), "An");

    @Test
    void coversAllVocabularyWithStableGroupsAndRebalancesSingleton() {
        for (int size : List.of(4, 6, 8, 10, 12)) {
            for (int count : List.of(10, size + 1, size + 2)) {
                var wheel = wheel(count, size, WORD_CHALLENGE, BOTH, false, null);
                var drawn = new HashSet<UUID>();
                var groups = new ArrayList<Integer>();
                UUID group = null;
                for (int i = 0; i < count; i++) {
                    wheel.begin(an);
                    var before = wheel.view(false, an.id(), 0);
                    if (!before.wheelId().equals(group)) {
                        group = before.wheelId();
                        groups.add(before.segments().size());
                    }
                    assertTrue(before.segments().size() >= 2 && before.segments().size() <= size);
                    assertTrue(wheel.spin(100, 3600));
                    assertFalse(wheel.spin(200, 3600));
                    var spinning = wheel.view(false, an.id(), 200);
                    assertEquals(LuckyWheel.Phase.SPINNING, spinning.phase());
                    assertEquals(before.wheelId(), spinning.wheelId());
                    assertEquals(before.segments(), spinning.segments());
                    assertTrue(drawn.add(spinning.spin().targetId()));
                    assertEquals(spinning.spin().targetId(), before.segments().get(spinning.spin().index()).id());
                    assertThrows(RoomError.class, () -> wheel.assess(CORRECT, 200));
                    assertTrue(wheel.assess(CORRECT, 3700));
                    assertFalse(wheel.assess(CORRECT, 3701));
                    assertThrows(RoomError.class, () -> wheel.assess(INCORRECT, 3800));
                }
                assertEquals(count, wheel.summary(null).words().size());
                if (size == 6 && count == 10) assertEquals(List.of(6, 4), groups);
                if (size == 6 && count == 7) assertEquals(List.of(5, 2), groups);
            }
        }
    }

    @Test
    void checksPermissionsAndSanitizesEachLearningMode() {
        for (var mode : LuckyWheel.Mode.values()) for (var permission : LuckyWheel.Permission.values()) {
            var wheel = wheel(4, 4, mode, permission, false, null);
            wheel.begin(an);
            var before = wheel.view(false, an.id(), 0);
            assertFalse(before.canSpin());
            if (permission != TEACHER) {
                assertTrue(wheel.setPupilSpinUnlocked(true, 0));
                assertTrue(wheel.view(false, an.id(), 0).canSpin());
            } else assertThrows(RoomError.class, () -> wheel.setPupilSpinUnlocked(true, 0));
            assertEquals(permission != PUPIL, wheel.view(true, null, 0).canSpin());
            assertFalse(wheel.view(false, UUID.randomUUID(), 0).canSpin());
            assertTrue(before.segments().stream().allMatch(item ->
                (item.word() == null) == (mode == PICTURE_CHALLENGE) && (item.picture() == null) == (mode == WORD_CHALLENGE)));
            assertNull(wheel.view(true, null, 0).answer());
            wheel.spin(0, 1);
            assertFalse(wheel.view(true, null, 0).pupilSpinUnlocked());
            assertNull(wheel.view(false, an.id(), 1).answer());
            assertNotNull(wheel.view(true, null, 1).answer().word());
            wheel.assess(mode == FLASHCARD_REVIEW ? COMPLETED : INCORRECT, 1);
            assertNotNull(wheel.view(false, an.id(), 1).answer().meaning());
        }
    }

    @Test
    void wordModeRevealsOnlyTheGradedImageAndAllowsWordsWithoutImages() {
        var imageId = UUID.randomUUID().toString();
        var cards = List.of(new Lesson.Card("bag", "Cặp sách", new Lesson.Picture(Lesson.PictureKind.UPLOAD, imageId), ""),
            new Lesson.Card("book", "Sách", null, ""));
        var settings = new LuckyWheel.Settings(WORD_CHALLENGE, BOTH, 4, true, false, null, "");
        for (var mark : List.of(CORRECT, INCORRECT)) {
            var wheel = new LuckyWheel(cards, settings);
            for (int turn = 0; turn < 2; turn++) {
                wheel.begin(an);
                wheel.spin(0, 1);
                assertFalse(wheel.includesImage(imageId));
                assertNull(wheel.view(false, an.id(), 1).answer());
                wheel.assess(mark, 1);
                var answer = wheel.view(false, an.id(), 1).answer();
                boolean bag = answer.word().equals("bag");
                assertEquals(bag ? "Cặp sách" : "Sách", answer.meaning());
                assertEquals(bag ? imageId : null, answer.picture() == null ? null : answer.picture().value());
                assertEquals(bag, wheel.includesImage(imageId));
            }
        }
    }

    @Test
    void validatesAssetsAndBoundsRepeatingGames() {
        assertEquals(5, wheel(5, 6, WORD_CHALLENGE, BOTH, true, null).totalTurns);
        var repeat = wheel(2, 6, FLASHCARD_REVIEW, BOTH, true, 5);
        var sightings = new HashSet<UUID>();
        for (int i = 0; i < 5; i++) {
            repeat.begin(an);
            if (i == 4) repeat.assess(SKIPPED, 0);
            else {
                repeat.spin(0, 0);
                sightings.add(repeat.view(false, an.id(), 0).spin().targetId());
                repeat.assess(COMPLETED, 0);
            }
        }
        assertTrue(sightings.size() <= 2);
        assertEquals(new LuckyWheel.Counts(0, 0, 4, 1), repeat.summary(an.id()).counts());
        assertEquals(5, repeat.totalTurns);
        var cards = List.of(new Lesson.Card("this", "", null, null), new Lesson.Card("that", "", null, null));
        var picture = new LuckyWheel.Settings(PICTURE_CHALLENGE, BOTH, 6, true, false, null, "");
        assertEquals("WHEEL_NEEDS_WORDS", assertThrows(RoomError.class, () -> new LuckyWheel(cards, picture)).code);
        assertEquals("WHEEL_CONFIRM_FEWER", assertThrows(RoomError.class, () -> new LuckyWheel(cards, LuckyWheel.Settings.resolve(null))).code);
        assertEquals("WHEEL_SETTINGS", assertThrows(RoomError.class, () -> LuckyWheel.Settings.resolve(
            new LuckyWheel.Settings(WORD_CHALLENGE, BOTH, 4, true, true, 61, ""))).code);
    }

    @Test
    void shufflesCompleteCyclesWithoutCountingPreviewOrDuplicateActions() {
        for (int total : List.of(10, 15, 20)) {
            var wheel = wheel(10, 6, WORD_CHALLENGE, BOTH, total > 10, total);
            assertEquals(6, wheel.preview().segments().size());
            assertTrue(wheel.usage().stream().allMatch(usage -> usage.equals(new LuckyWheel.Usage(0, 0, 0))));
            UUID previous = null;
            for (int turn = 0; turn < total; turn++) {
                wheel.begin(an);
                var before = wheel.view(true, null, 0);
                assertTrue(wheel.spin(0, 1));
                assertFalse(wheel.spin(0, 1));
                var after = wheel.view(true, null, 1);
                assertEquals(before.wheelId(), after.wheelId());
                assertTrue(before.segments().stream().anyMatch(segment -> segment.id().equals(after.spin().targetId()) && !segment.used()));
                assertNotEquals(previous, after.spin().targetId());
                previous = after.spin().targetId();
                var mark = turn == 1 ? SKIPPED : INCORRECT;
                assertTrue(wheel.assess(mark, 1));
                assertFalse(wheel.assess(mark, 1));
            }
            assertEquals(total, wheel.usage().stream().mapToInt(LuckyWheel.Usage::selectedCount).sum());
            assertEquals(total - 1, wheel.usage().stream().mapToInt(LuckyWheel.Usage::practicedCount).sum());
            assertEquals(total - 10, wheel.usage().stream().filter(usage -> usage.selectedCount() == 2).count());
            assertTrue(wheel.usage().stream().allMatch(usage -> usage.selectedCount() >= 1 && usage.selectedCount() <= 2));
            assertEquals(total == 10 ? 10 : total == 15 ? 16 : 20,
                wheel.usage().stream().mapToInt(LuckyWheel.Usage::appearanceCount).sum());
        }
    }

    @Test
    void distinguishesHomonymsAndFavorsCardsTheAssignedPupilHasNotPracticed() {
        var cards = List.of(new Lesson.Card("bat", "Con dơi", null, ""), new Lesson.Card("bat", "Gậy", null, ""),
            new Lesson.Card(" BAT ", "gậy", null, ""), new Lesson.Card("ball", "Quả bóng", null, ""));
        assertEquals(3, LuckyWheel.eligible(cards, WORD_CHALLENGE).size());
        var wheel = new LuckyWheel(cards, new LuckyWheel.Settings(WORD_CHALLENGE, BOTH, 4, true, true, 6, ""), new Random(12));
        wheel.begin(an);
        wheel.spin(0, 1);
        var practiced = wheel.view(true, null, 1).spin().targetId();
        wheel.assess(CORRECT, 1);
        var bao = new LuckyWheel.Person(UUID.randomUUID(), "Bảo");
        for (int i = 0; i < 2; i++) {
            wheel.begin(bao);
            wheel.spin(0, 1);
            wheel.assess(CORRECT, 1);
        }
        wheel.begin(an);
        wheel.spin(0, 1);
        assertNotEquals(practiced, wheel.view(true, null, 1).spin().targetId());
    }

    private LuckyWheel wheel(int count, int size, LuckyWheel.Mode mode, LuckyWheel.Permission permission, boolean repeat, Integer turns) {
        var cards = IntStream.range(0, count).mapToObj(i -> new Lesson.Card("English " + i, "Nghĩa " + i,
            new Lesson.Picture(Lesson.PictureKind.UPLOAD, UUID.randomUUID().toString()), "")).toList();
        return new LuckyWheel(cards, LuckyWheel.Settings.resolve(new LuckyWheel.Settings(mode, permission, size, true, repeat, turns, "Can you say it?")), new Random(23));
    }
}
