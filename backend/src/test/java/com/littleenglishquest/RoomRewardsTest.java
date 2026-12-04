package com.littleenglishquest;

import static com.littleenglishquest.RoomRewards.Outcome.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.junit.jupiter.api.Test;

class RoomRewardsTest {
    @Test
    void rewardsComboMilestonesOnceAndKeepsTheHighestCombo() {
        var rewards = new RoomRewards();
        var pupil = UUID.randomUUID();
        for (int round = 1; round <= 10; round++) {
            rewards.grade(round, pupil, CORRECT);
            rewards.grade(round, pupil, CORRECT);
            if (round == 3) assertThat(rewards.view(pupil).gameStars()).isEqualTo(7);
            if (round == 5) assertThat(rewards.view(pupil).gameStars()).isEqualTo(13);
        }
        assertThat(rewards.view(pupil)).isEqualTo(new RoomRewards.View(100, 26, 26, 0, 10, 10, 10, 10));
        rewards.grade(11, pupil, COMPLETED);
        assertThat(rewards.view(pupil).combo()).isEqualTo(10);
        rewards.grade(12, pupil, INCORRECT);
        assertThat(rewards.view(pupil).combo()).isZero();
        rewards.grade(13, pupil, CORRECT);
        rewards.grade(14, pupil, SKIPPED);
        assertThat(rewards.view(pupil)).isEqualTo(new RoomRewards.View(110, 30, 30, 0, 0, 10, 11, 12));
        rewards.nextGame();
        assertThat(rewards.view(pupil)).isEqualTo(new RoomRewards.View(0, 0, 30, 0, 0, 0, 0, 0));
        rewards.grade(1, pupil, CORRECT);
        assertThat(rewards.view(pupil).sessionStars()).isEqualTo(32);
    }
    @Test
    void reopeningRestoresThePreviousComboAndKeepsManualAwards() {
        var rewards = new RoomRewards();
        var pupil = UUID.randomUUID();
        rewards.grade(1, pupil, CORRECT);
        rewards.grade(2, pupil, INCORRECT);
        rewards.give(pupil, UUID.randomUUID());
        rewards.reopen(2, pupil);
        assertThat(rewards.view(pupil)).isEqualTo(new RoomRewards.View(10, 2, 3, 1, 1, 1, 1, 1));
        rewards.grade(2, pupil, CORRECT);
        assertThat(rewards.view(pupil)).isEqualTo(new RoomRewards.View(20, 4, 5, 1, 2, 2, 2, 2));
    }
}
