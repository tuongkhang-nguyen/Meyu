package com.littleenglishquest;

import static com.littleenglishquest.RoomRewards.Outcome.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.junit.jupiter.api.Test;

class RoomRewardsTest {
    private final RoomRewards rewards = new RoomRewards();
    private final UUID pupil = UUID.randomUUID();

    private int stars() { return rewards.view(pupil).gameStars(); }

    @Test
    void everyThirdRightAnswerInARowEarnsOneMore() {
        for (int round = 1; round <= 10; round++) {
            rewards.grade(round, pupil, CORRECT);
            rewards.grade(round, pupil, CORRECT);
            if (round == 3) assertThat(stars()).isEqualTo(7);
            if (round == 6) assertThat(stars()).isEqualTo(14);
        }
        assertThat(rewards.view(pupil)).isEqualTo(new RoomRewards.View(100, 23, 23, 0, 10, 10, 10, 10));
        rewards.grade(11, pupil, COMPLETED);
        assertThat(rewards.view(pupil).combo()).isEqualTo(10);
        rewards.grade(12, pupil, INCORRECT);
        assertThat(rewards.view(pupil).combo()).isZero();
        rewards.grade(13, pupil, CORRECT);
        rewards.grade(14, pupil, SKIPPED);
        assertThat(rewards.view(pupil)).isEqualTo(new RoomRewards.View(110, 26, 26, 0, 0, 10, 11, 12));
        rewards.nextGame();
        assertThat(rewards.view(pupil)).isEqualTo(new RoomRewards.View(0, 0, 26, 0, 0, 0, 0, 0));
        rewards.grade(1, pupil, CORRECT);
        assertThat(rewards.view(pupil).sessionStars()).isEqualTo(28);
    }

    @Test
    void correctingAMistakeEarnsOneAndARightAnswerKeepsItsTwo() {
        rewards.grade(1, pupil, CORRECT);
        rewards.grade(2, pupil, INCORRECT);
        assertThat(stars()).isEqualTo(2);
        rewards.give(pupil, UUID.randomUUID());
        rewards.reopen(2, pupil);
        assertThat(rewards.view(pupil)).isEqualTo(new RoomRewards.View(10, 2, 3, 1, 1, 1, 1, 1));
        rewards.grade(2, pupil, CORRECT);
        assertThat(rewards.view(pupil)).isEqualTo(new RoomRewards.View(20, 3, 4, 1, 0, 1, 2, 2));
        // The teacher asks everyone to try again: a child who was right the first time loses nothing.
        rewards.grade(3, pupil, CORRECT);
        rewards.reopen(3);
        rewards.grade(3, pupil, CORRECT);
        assertThat(stars()).isEqualTo(5);
    }

    @Test
    void finishingPaysOnceTheLimitHoldsAndAReplayPaysOnlyForFinishing() {
        rewards.nextGame("animals");
        for (int round = 0; round < 20; round++) rewards.grade(round, pupil, CORRECT);
        assertThat(stars()).isEqualTo(30);
        rewards.finish(pupil);
        assertThat(stars()).isEqualTo(30);

        rewards.nextGame("food");
        rewards.grade(0, pupil, INCORRECT);
        rewards.finish(pupil);
        assertThat(stars()).isEqualTo(3);

        rewards.nextGame("animals");
        rewards.grade(0, pupil, CORRECT);
        assertThat(rewards.view(pupil).correct()).isOne();
        assertThat(stars()).isZero();
        rewards.finish(pupil);
        assertThat(stars()).isEqualTo(3);
        var friend = UUID.randomUUID();
        rewards.grade(0, friend, CHEER);
        assertThat(rewards.view(friend)).isEqualTo(new RoomRewards.View(0, 1, 1, 0, 0, 0, 0, 0));
        assertThat(rewards.view(pupil).sessionStars()).isEqualTo(36);
    }
}
