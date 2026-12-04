package com.littleenglishquest;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

final class Curriculum {
    static final Pattern CODE = Pattern.compile("[A-Za-z0-9][A-Za-z0-9_-]{0,79}");
    static final List<String> CROP_FIELDS = List.of("crop_x", "crop_y", "crop_width", "crop_height");
    static final List<String> PDF_FIELDS = List.of("pdf_page", "image_group", "image_order", "image_label",
        "crop_x", "crop_y", "crop_width", "crop_height");
    static final String PDF_SOURCE = "pdf_sha256";
    static final String PDF_HASH = "pdf_source_sha256";

    record Row(Map<String, String> fields, List<String> lessons) {
        String get(String field) { return fields.getOrDefault(field, ""); }
    }
    record Book(long revision, Row info, Map<String, List<Row>> tables) {
        String code() { return info.get("curriculum_code"); }
        List<Row> rows(String table) { return tables.getOrDefault(table, List.of()); }
    }
    record Issue(String sheet, int row, String column, String message) {}
    record Ref(String table, String code) {}
    record Selection(String curriculum, String unit, List<String> lessons, List<Ref> items) {}
    record Location(String sheet, int row) {}

    record Sheet(String name, List<String> columns, Set<String> required, List<String> extras, Map<String, List<String>> choices) {
        String key() { return columns.getFirst(); }
        boolean content() { return required.contains("lesson_code") && !name.equals("Lessons"); }
        List<String> editable() {
            var fields = new ArrayList<>(columns);
            if (content()) fields.remove("lesson_code");
            fields.addAll(extras);
            return List.copyOf(fields);
        }
    }

    static final List<Sheet> SCHEMA = List.of(
        sheet("Curriculum", "curriculum_code title edition level description " + PDF_SOURCE, "curriculum_code title", "image_key", Map.of()),
        sheet("Units", "unit_code unit_number title topic unit_type sort_order description",
            "unit_code title unit_type sort_order", "image_key",
            Map.of("unit_type", List.of("STARTER", "STANDARD", "REVIEW", "FLUENCY", "OTHER"))),
        sheet("Lessons", "lesson_code unit_code lesson_number title lesson_type objectives sort_order",
            "lesson_code unit_code title lesson_type sort_order", "notes",
            Map.of("lesson_type", List.of("WORDS", "GRAMMAR", "SONG", "PHONICS", "READING", "LISTENING", "SPEAKING", "WRITING", "SKILLS", "OTHER"))),
        sheet("Vocabulary", "vocabulary_code lesson_code word meaning example read_prompt image_key notes pdf_page image_group image_order image_label crop_x crop_y crop_width crop_height", "vocabulary_code lesson_code word", PDF_HASH, Map.of()),
        sheet("Grammar", "grammar_code lesson_code title pattern explanation example notes", "grammar_code lesson_code title pattern", "", Map.of()),
        sheet("Phonics", "phonics_code lesson_code sound word sound_position image_key notes", "phonics_code lesson_code sound word", "", Map.of()),
        sheet("Sentences", "sentence_code lesson_code grammar_code prompt answer accepted_answers meaning image_key notes",
            "sentence_code lesson_code prompt answer", "", Map.of()));

    private static Sheet sheet(String name, String columns, String required, String extras, Map<String, List<String>> choices) {
        return new Sheet(name, List.of(columns.split(" ")), Set.of(required.split(" ")),
            extras.isEmpty() ? List.of() : List.of(extras.split(" ")), choices);
    }

    static String text(String value) {
        return value == null ? "" : Normalizer.normalize(value.replace("\r\n", "\n").replace('\r', '\n').strip(), Normalizer.Form.NFC);
    }

    static Row row(Sheet sheet, Map<String, String> fields, List<String> lessons) {
        var normalized = new LinkedHashMap<String, String>();
        for (String field : sheet.editable()) normalized.put(field, text(fields.get(field)));
        return new Row(Map.copyOf(normalized), lessons == null ? List.of() : lessons.stream().map(Curriculum::text).toList());
    }

    static void validateRow(Sheet sheet, Row row, int number, List<Issue> issues) {
        for (String field : sheet.editable()) {
            String value = row.get(field);
            String message = null;
            if (value.isEmpty() && sheet.required().contains(field)) message = "Thiếu dữ liệu bắt buộc.";
            else if (value.length() > limit(field)) message = "Nội dung vượt giới hạn " + limit(field) + " ký tự.";
            else if (value.codePoints().anyMatch(cp -> Character.isISOControl(cp) && cp != '\n' && cp != '\t')) message = "Ký tự không hợp lệ.";
            else if (field.equals(PDF_SOURCE) && !value.isEmpty() && !value.matches("[a-fA-F0-9]{64}")) message = "Mã kiểm tra PDF cần đủ 64 ký tự.";
            else if (!value.isEmpty() && (field.endsWith("_code") || field.equals("image_key")) && !CODE.matcher(value).matches()) {
                message = "Mã chỉ dùng chữ không dấu, số, dấu gạch ngang hoặc gạch dưới.";
            } else if (!value.isEmpty() && field.equals("sort_order") && !value.matches("\\d{1,6}")) message = "Dùng số nguyên từ 0 đến 999999.";
            else if (!value.isEmpty() && sheet.choices().containsKey(field) && !sheet.choices().get(field).contains(value)) message = "Loại không hợp lệ.";
            if (message != null) issues.add(new Issue(sheet.name(), number, field, message));
        }
    }

    private static int limit(String field) {
        return switch (field) {
            case "title", "word", "answer" -> 100;
            case "meaning", "image_label" -> 160;
            case "pdf_page", "image_group", "image_order" -> 12;
            case PDF_HASH, PDF_SOURCE -> 64;
            case "crop_x", "crop_y", "crop_width", "crop_height" -> 64;
            case "read_prompt", "prompt" -> 240;
            default -> 2000;
        };
    }

    static Book normalize(Book input) {
        var issues = new ArrayList<Issue>();
        if (input == null || input.info() == null || input.info().fields() == null || input.tables() == null) {
            throw new Invalid(List.of(new Issue("Curriculum", 2, "curriculum_code", "Dữ liệu giáo trình không hợp lệ.")));
        }
        var info = row(SCHEMA.getFirst(), input.info().fields(), null);
        validateRow(SCHEMA.getFirst(), info, 2, issues);
        var tables = new LinkedHashMap<String, List<Row>>();
        for (Sheet sheet : SCHEMA.subList(1, SCHEMA.size())) {
            var rows = new ArrayList<Row>();
            var keys = new HashSet<String>();
            List<Row> incoming = input.tables().getOrDefault(sheet.name(), List.of());
            if (incoming == null || incoming.size() > 5000) {
                issues.add(new Issue(sheet.name(), 1, sheet.key(), "Tối đa 5000 mục mỗi nhóm."));
                continue;
            }
            int number = 1;
            for (Row source : incoming) {
                number++;
                if (source == null || source.fields() == null) {
                    issues.add(new Issue(sheet.name(), number, sheet.key(), "Dòng không hợp lệ."));
                    continue;
                }
                Row row = row(sheet, source.fields(), sheet.content() ? source.lessons() : null);
                validateRow(sheet, row, number, issues);
                if (!keys.add(row.get(sheet.key()))) issues.add(new Issue(sheet.name(), number, sheet.key(), "Mã bị trùng."));
                if (new HashSet<>(row.lessons()).size() != row.lessons().size()) issues.add(new Issue(sheet.name(), number, "lesson_code", "Bài học bị gắn trùng."));
                rows.add(row);
            }
            tables.put(sheet.name(), List.copyOf(rows));
        }
        var book = new Book(input.revision(), info, Map.copyOf(tables));
        references(book, Map.of(), issues);
        if (!issues.isEmpty()) throw new Invalid(issues);
        return book;
    }

    static void references(Book book, Map<Ref, Location> locations, List<Issue> issues) {
        var units = keys(book.rows("Units"), "unit_code");
        var lessons = keys(book.rows("Lessons"), "lesson_code");
        var grammar = keys(book.rows("Grammar"), "grammar_code");
        for (Sheet sheet : SCHEMA.subList(2, SCHEMA.size())) {
            var rows = book.rows(sheet.name());
            for (int i = 0; i < rows.size(); i++) {
                Row row = rows.get(i);
                int number = locations.getOrDefault(new Ref(sheet.name(), row.get(sheet.key())), new Location(sheet.name(), i + 2)).row();
                if (sheet.name().equals("Lessons") && !units.contains(row.get("unit_code"))) {
                    issues.add(new Issue(sheet.name(), number, "unit_code", "Unit không tồn tại: " + row.get("unit_code")));
                }
                for (String lesson : row.lessons()) {
                    int linkRow = locations.getOrDefault(new Ref(sheet.name(), row.get(sheet.key()) + "/" + lesson),
                        new Location(sheet.name(), number)).row();
                    if (!lessons.contains(lesson)) issues.add(new Issue(sheet.name(), linkRow, "lesson_code", "Bài học không tồn tại: " + lesson));
                }
                if (sheet.name().equals("Sentences") && !row.get("grammar_code").isEmpty() && !grammar.contains(row.get("grammar_code"))) {
                    issues.add(new Issue(sheet.name(), number, "grammar_code", "Chủ điểm ngữ pháp không tồn tại: " + row.get("grammar_code")));
                }
            }
        }
    }

    private static Set<String> keys(List<Row> rows, String field) {
        var keys = new HashSet<String>();
        rows.forEach(row -> keys.add(row.get(field)));
        return keys;
    }

    static final class Invalid extends RuntimeException {
        final List<Issue> issues;
        Invalid(List<Issue> issues) { this.issues = List.copyOf(issues); }
    }
}
