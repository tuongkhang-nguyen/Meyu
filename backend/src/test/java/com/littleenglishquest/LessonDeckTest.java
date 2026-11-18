package com.littleenglishquest;

import static com.littleenglishquest.GameDeck.Mode.*;
import static org.assertj.core.api.Assertions.*;

import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

class LessonDeckTest {
    @TempDir Path storage;

    @Test
    void orderedCardsProduceTwoChoicesAndSeparateReadingPromptFromAnswer() {
        var decks = new LessonDecks(new LessonImages(storage.toString()));
        var cards = List.of(
            card("rainy", "Có mưa", "🌧️", "It is rainy today."),
            card("sunny", "Có nắng", "☀️", ""),
            card("cloudy", "Nhiều mây", "☁️", ""));
        var draft = decks.draft(new Lesson.Draft("Weather", "", cards));
        var deck = decks.build(draft, LISTEN_PICTURE, 2);
        assertThat(deck.questions()).extracting(GameDeck.Question::answerWord).containsExactly("rainy", "sunny", "cloudy");
        assertThat(deck.questions().getFirst().prompt()).isEqualTo("It is rainy today.");
        assertThat(deck.questions()).allSatisfy(question -> {
            assertThat(question.options()).hasSize(2).contains(question.answer());
            assertThat(question.labels()).isNull();
            assertThat(question.pictures()).hasSize(2);
        });
        assertThat(decks.build(draft, PICTURE_WORD, 3).questions().getFirst().cluePicture().value()).isEqualTo("🌧️");
        assertThat(decks.build(draft, MEANING_WORD, 3).questions().getFirst().clue()).isEqualTo("Có mưa");
    }

    @Test
    void incompleteDraftIsAcceptedAndPreviewReportsTheRelevantCards() {
        var decks = new LessonDecks(new LessonImages(storage.toString()));
        var draft = decks.draft(new Lesson.Draft("Weather", "", List.of(
            new Lesson.Card("rainy", "", null, ""),
            card(" Rainy ", "Mưa", "🌧️", ""),
            card("cloudy", "mưa", "☁️", ""))));
        assertThatThrownBy(() -> decks.build(draft, LISTEN_PICTURE, 2))
            .isInstanceOfSatisfying(Lesson.Invalid.class, error -> assertThat(error.issues).contains(
                new Lesson.Issue(0, "picture", "REQUIRED_PICTURE"),
                new Lesson.Issue(0, "word", "DUPLICATE_WORD"),
                new Lesson.Issue(1, "word", "DUPLICATE_WORD")));
        assertThatThrownBy(() -> decks.build(draft, MEANING_WORD, 3))
            .isInstanceOfSatisfying(Lesson.Invalid.class, error -> assertThat(error.issues).contains(
                new Lesson.Issue(0, "meaning", "REQUIRED_MEANING"),
                new Lesson.Issue(1, "meaning", "DUPLICATE_MEANING")));
    }

    @Test
    void validatesImageBytesAndSizeIndependentlyOfTheFilename() {
        var images = new LessonImages(storage.toString());
        var fake = new MockMultipartFile("image", "weather.png", "image/png", new byte[] {0, 1, 2});
        assertThatThrownBy(() -> images.upload(fake)).isInstanceOf(RoomError.class).hasMessage("IMAGE_FORMAT");
        var large = new MockMultipartFile("image", "weather.png", "image/png", new byte[5 * 1024 * 1024 + 1]);
        assertThatThrownBy(() -> images.upload(large)).isInstanceOf(RoomError.class).hasMessage("IMAGE_SIZE");
    }

    private static Lesson.Card card(String word, String meaning, String emoji, String prompt) {
        return new Lesson.Card(word, meaning, new Lesson.Picture(Lesson.PictureKind.EMOJI, emoji), prompt);
    }
}
