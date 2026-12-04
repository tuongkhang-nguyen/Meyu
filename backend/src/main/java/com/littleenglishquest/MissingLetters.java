package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

final class MissingLetters {
    private static final Pattern WORD = Pattern.compile("[a-zA-Z]+(?:[ '\u2019-]+[a-zA-Z]+)*");
    static final String COMPLETE = "complete";

    enum Difficulty { EASY, NORMAL, HARD }

    record Settings(Difficulty difficulty, Integer questionCount, Boolean showPicture) {
        static Settings resolve(Settings input, int available) {
            var difficulty = input == null || input.difficulty == null ? Difficulty.EASY : input.difficulty;
            int count = input == null || input.questionCount == null ? available : input.questionCount;
            if (count < 1 || count > available) throw new RoomError(BAD_REQUEST, "LETTERS_QUESTION_COUNT");
            return new Settings(difficulty, count, difficulty != Difficulty.HARD || !Boolean.FALSE.equals(input.showPicture));
        }
    }

    record Puzzle(List<String> cells, List<String> masked, List<Integer> blanks, List<String> options,
                  Map<Integer, List<String>> hints) {
        View view(Progress progress, boolean hinted, boolean revealed) {
            Map<Integer, String> filled = progress == null ? Map.of() : Map.copyOf(progress.filled);
            Map<Integer, Boolean> grades = null;
            if (revealed) {
                grades = new HashMap<>();
                for (var entry : filled.entrySet()) grades.put(entry.getKey(), cells.get(entry.getKey()).equals(entry.getValue()));
            }
            return new View(masked, blanks, options, filled, hinted && !revealed ? hints : Map.of(),
                progress == null ? 0 : progress.step, complete(progress), grades,
                revealed ? String.join("", cells) : null, revealed ? correct(progress) : null);
        }

        boolean complete(Progress progress) {
            return progress != null && progress.filled.size() == blanks.size();
        }

        boolean correct(Progress progress) {
            return complete(progress) && blanks.stream().allMatch(position -> cells.get(position).equals(progress.filled.get(position)));
        }

        String response(Progress progress) {
            var word = new ArrayList<>(masked);
            progress.filled.forEach(word::set);
            return String.join("", word);
        }
    }

    record View(List<String> cells, List<Integer> blanks, List<String> options, Map<Integer, String> filled,
                Map<Integer, List<String>> hints, int step, boolean complete, Map<Integer, Boolean> grades,
                String answer, Boolean correct) {}

    static final class Progress {
        final Map<Integer, String> filled = new HashMap<>();
        int step;
        void place(int position, String letter) {
            filled.put(position, letter);
            step++;
        }
    }

    static boolean validWord(String word) { return WORD.matcher(word).matches(); }

    static Puzzle create(String word, Difficulty difficulty) {
        return create(word, difficulty, -1);
    }

    static Puzzle create(String word, Difficulty difficulty, int previousBlank) {
        var cells = word.toUpperCase(Locale.ROOT).chars().mapToObj(code -> Character.toString(code)).toList();
        var positions = new ArrayList<Integer>();
        for (int i = 0; i < cells.size(); i++) {
            char letter = cells.get(i).charAt(0);
            if (letter >= 'A' && letter <= 'Z') positions.add(i);
        }
        int requested = switch (difficulty) {
            case EASY -> 1;
            case NORMAL -> positions.size() >= 5 ? 2 : 1;
            case HARD -> Math.clamp((positions.size() + 1) / 2, 1, 4);
        };
        int count = Math.min(requested, Math.max(1, positions.size() - 1));
        if (count == 1 && positions.size() > 1) positions.remove(Integer.valueOf(previousBlank));
        Collections.shuffle(positions);
        List<Integer> blanks = positions.subList(0, count).stream().sorted().toList();
        Set<String> letters = new LinkedHashSet<>();
        blanks.forEach(position -> letters.add(cells.get(position)));
        var alphabet = new ArrayList<>("ABCDEFGHIJKLMNOPQRSTUVWXYZ".chars().mapToObj(Character::toString).toList());
        Collections.shuffle(alphabet);
        int optionCount = switch (difficulty) {
            case EASY -> 3;
            case NORMAL -> count == 1 ? 4 : 6;
            case HARD -> Math.min(8, count + 4);
        };
        for (String letter : alphabet) {
            if (letters.size() >= optionCount) break;
            letters.add(letter);
        }
        var options = new ArrayList<>(letters);
        Collections.shuffle(options);
        var masked = new ArrayList<>(cells);
        Map<Integer, List<String>> hints = new HashMap<>();
        for (int position : blanks) {
            masked.set(position, "_");
            String answer = cells.get(position);
            var others = options.stream().filter(option -> !option.equals(answer)).toList();
            String other = others.get(position % others.size());
            hints.put(position, options.stream().filter(option -> option.equals(answer) || option.equals(other)).toList());
        }
        return new Puzzle(cells, List.copyOf(masked), blanks, List.copyOf(options), Map.copyOf(hints));
    }
}
