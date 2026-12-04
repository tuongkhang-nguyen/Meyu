package com.littleenglishquest;

import static com.littleenglishquest.VocabularyClassification.*;
import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class VocabularyClassificationTest {
    private record WordCase(String word, String canonical, Category category, Source source) {}
    private record ContextCase(String word, String meaning, String title, Category category) {}
    private record TopicCase(List<String> words, Topic topic, Scene scene) {}

    @Test
    void normalizesWholeWordsAndDeclaredVariantsWithoutSubstringGuesses() {
        for (var example : List.of(
                new WordCase("  —ＰＥＮＣＩＬ！ ", "pencil", Category.SCHOOL_SUPPLIES, Source.EXACT_MATCH),
                new WordCase("pencils", "pencil", Category.SCHOOL_SUPPLIES, Source.ALIAS_MATCH),
                new WordCase(" colour ", "color", Category.COLOR, Source.ALIAS_MATCH),
                new WordCase("school  bag", "schoolbag", Category.SCHOOL_SUPPLIES, Source.ALIAS_MATCH),
                new WordCase("toy car", "toy car", Category.TOY, Source.PHRASE_MATCH),
                new WordCase("ice cream!", "ice cream", Category.FOOD, Source.PHRASE_MATCH),
                new WordCase("traffic-light", "traffic light", Category.FIXTURES, Source.PHRASE_MATCH),
                new WordCase("orange juice", "orange juice", Category.DRINK, Source.PHRASE_MATCH),
                new WordCase("carpet", "carpet", Category.HOUSEHOLD, Source.EXACT_MATCH),
                new WordCase("butterfly", "butterfly", Category.INSECT, Source.EXACT_MATCH),
                new WordCase("carpeted", "carpeted", Category.GENERAL, Source.FALLBACK),
                new WordCase("xylophonic", "xylophonic", Category.GENERAL, Source.FALLBACK))) {
            var entry = single(example.word(), "", "");
            assertEquals(example.word(), entry.word());
            assertEquals(example.canonical(), entry.normalizedWord(), example.word());
            assertEquals(example.category(), entry.category(), example.word());
            assertEquals(example.source(), entry.classificationSource(), example.word());
        }
    }

    @Test
    void meaningsTakePriorityAndTiesRemainAmbiguous() {
        for (var example : List.of(
                new ContextCase("orange", "", "Fruits", Category.FRUIT),
                new ContextCase("orange", "", "Colors", Category.COLOR),
                new ContextCase("orange", "quả cam", "Colors", Category.FRUIT),
                new ContextCase("bat", "", "Animals", Category.ANIMAL),
                new ContextCase("bat", "", "Sports", Category.SPORTS),
                new ContextCase("mouse", "", "Animals", Category.ANIMAL),
                new ContextCase("mouse", "", "Computer", Category.ELECTRONICS),
                new ContextCase("mouse", "chuột máy tính", "Animals", Category.ELECTRONICS),
                new ContextCase("watch", "", "Accessories", Category.ACCESSORY),
                new ContextCase("watch", "", "Actions", Category.ACTION),
                new ContextCase("car", "", "Toys", Category.TOY),
                new ContextCase("car", "ô tô", "Transport", Category.TRANSPORT),
                new ContextCase("rubber", "cao su", "School things", Category.MATERIAL),
                new ContextCase("orange", "", "Colors and Fruits", Category.GENERAL),
                new ContextCase("orange", "", "", Category.GENERAL))) {
            var entry = single(example.word(), example.meaning(), example.title());
            assertEquals(example.category(), entry.category(), example.toString());
            assertEquals(example.category() == Category.GENERAL, entry.ambiguous(), example.toString());
        }
        assertEquals(Category.FIXTURES, single("door", "", "School things").category());
        assertEquals(Category.FURNITURE, single("bookcase", "", "School things").category());
    }

    @Test
    void infersSchoolFromTheSelectedWordsWithoutUsingATextbookId() {
        var input = input(List.of("bag", "book", "bookcase", "pencil", "rubber", "window", "ruler", "door", "folder", "pen"), "What's this?");
        var result = classify(input);
        assertEquals(result, classify(input));
        assertEquals(Map.of(Category.SCHOOL_SUPPLIES, 7L, Category.FIXTURES, 2L, Category.FURNITURE, 1L),
            result.entries().stream().collect(Collectors.groupingBy(Entry::category, Collectors.counting())));
        assertEquals(Topic.SCHOOL, result.topic());
        assertEquals(Scene.CLASSROOM, result.scene());
        assertEquals(List.of(Zone.FLOOR, Zone.DESK), result.entries().getFirst().preferredZones());
        assertEquals(Size.LARGE, single("window", "", "").sizeHint());
        assertEquals(List.of(Zone.GENERAL_DISPLAY), single("run", "", "").preferredZones());
    }

    @Test
    void infersTopicsFromCoverageAndFallsBackForMixedOrUnsupportedContent() {
        for (var example : List.of(
                new TopicCase(List.of("dog", "cat", "monkey"), Topic.ANIMALS, Scene.ZOO),
                new TopicCase(List.of("apple", "banana", "orange"), Topic.FOOD, Scene.MARKET),
                new TopicCase(List.of("doll", "teddy bear", "car"), Topic.TOYS, Scene.PLAYROOM),
                new TopicCase(List.of("blue", "red", "orange"), Topic.COLORS_AND_SHAPES, Scene.MAGIC_PLAYGROUND),
                new TopicCase(List.of("run", "jump", "watch"), Topic.ACTIONS, Scene.MAGIC_PLAYGROUND),
                new TopicCase(List.of("apple", "dog", "pencil", "bicycle", "red"), Topic.MIXED, Scene.MAGIC_PLAYGROUND),
                new TopicCase(List.of("pencil", "zoogle", "fizzbit", "bloonka"), Topic.GENERAL, Scene.MAGIC_PLAYGROUND))) {
            var result = classify(input(example.words(), ""));
            assertEquals(example.topic(), result.topic(), example.toString());
            assertEquals(example.scene(), result.scene(), example.toString());
        }
        var draft = new Lesson.Draft("Fruits", "", List.of(new Lesson.Card("orange", "", null, "")));
        assertEquals(Category.FRUIT, classify(lesson(draft)).entries().getFirst().category());
    }

    private static Entry single(String word, String meaning, String title) {
        return classify(new Input(List.of(new Term("v-1", word, meaning)), List.of(title), null)).entries().getFirst();
    }

    private static Input input(List<String> words, String context) {
        return new Input(words.stream().map(word -> new Term(word, word, "")).toList(), List.of(context), null);
    }
}
