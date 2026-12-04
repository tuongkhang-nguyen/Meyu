package com.littleenglishquest;

import static com.littleenglishquest.Curriculum.*;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.springframework.web.multipart.MultipartFile;

final class CurriculumExcel {
    record Change(String sheet, String code, String column, String before, String after) {}
    record Addition(String sheet, String code, String name) {}
    record Count(int added, int updated) {}
    record Preview(Book book, Map<String, Count> counts, List<Addition> additions, List<Change> changes) {}
    record Import(Book book, Map<Ref, Location> locations) {}
    record MetadataPreview(Book book, List<Change> changes, List<Issue> skipped) {}
    private static final String MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private static final String REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private static final String PACKAGE = "http://schemas.openxmlformats.org/package/2006/relationships";


    private static final int TEMPLATE_INPUT_ROWS = 50;
    private static final int HEADER_STYLE = 1;
    private static final int BODY_STYLE = 2;
    private static final int TEXT_STYLE = 3;
    private static final int CROP_STYLE = 4;
    private static final Map<String, Integer> COLUMN_WIDTHS = Map.ofEntries(
        Map.entry("curriculum_code", 20), Map.entry("title", 32), Map.entry("edition", 18),
        Map.entry("level", 18), Map.entry("description", 65), Map.entry(PDF_SOURCE, 70),
        Map.entry("unit_code", 16), Map.entry("unit_number", 18), Map.entry("topic", 35),
        Map.entry("unit_type", 18), Map.entry("sort_order", 18),
        Map.entry("lesson_code", 20), Map.entry("lesson_number", 18), Map.entry("lesson_type", 18),
        Map.entry("objectives", 65), Map.entry("vocabulary_code", 35), Map.entry("word", 22),
        Map.entry("meaning", 45), Map.entry("example", 45), Map.entry("read_prompt", 35),
        Map.entry("image_key", 20), Map.entry("notes", 65), Map.entry("pdf_page", 14),
        Map.entry("image_group", 14), Map.entry("image_order", 14), Map.entry("image_label", 20),
        Map.entry("crop_x", 13), Map.entry("crop_y", 13), Map.entry("crop_width", 13), Map.entry("crop_height", 13),
        Map.entry("grammar_code", 18), Map.entry("pattern", 65), Map.entry("explanation", 65),
        Map.entry("phonics_code", 35), Map.entry("sound", 14), Map.entry("sound_position", 18),
        Map.entry("sentence_code", 18), Map.entry("prompt", 45), Map.entry("answer", 40), Map.entry("accepted_answers", 50));
    private static final String TEMPLATE_STYLES = """
        <styleSheet xmlns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'>
          <numFmts count='1'><numFmt numFmtId='164' formatCode='0.000000'/></numFmts>
          <fonts count='2'>
            <font><sz val='11'/><color rgb='FF000000'/><name val='Calibri'/><family val='2'/></font>
            <font><b/><sz val='11'/><color rgb='FFFFFFFF'/><name val='Calibri'/><family val='2'/></font>
          </fonts>
          <fills count='4'>
            <fill><patternFill patternType='none'/></fill>
            <fill><patternFill patternType='gray125'/></fill>
            <fill><patternFill patternType='solid'><fgColor rgb='FF6554C0'/><bgColor indexed='64'/></patternFill></fill>
            <fill><patternFill patternType='solid'><fgColor rgb='FFF5F3FC'/><bgColor indexed='64'/></patternFill></fill>
          </fills>
          <borders count='1'><border><left/><right/><top/><bottom/><diagonal/></border></borders>
          <cellStyleXfs count='1'><xf numFmtId='0' fontId='0' fillId='0' borderId='0'/></cellStyleXfs>
          <cellXfs count='5'>
            <xf numFmtId='0' fontId='0' fillId='0' borderId='0' xfId='0'/>
            <xf numFmtId='0' fontId='1' fillId='2' borderId='0' xfId='0' applyFont='1' applyFill='1' applyAlignment='1'><alignment vertical='center' wrapText='1'/></xf>
            <xf numFmtId='0' fontId='0' fillId='3' borderId='0' xfId='0' applyFill='1' applyAlignment='1'><alignment vertical='top' wrapText='1'/></xf>
            <xf numFmtId='49' fontId='0' fillId='3' borderId='0' xfId='0' applyNumberFormat='1' applyFill='1' applyAlignment='1'><alignment vertical='top' wrapText='1'/></xf>
            <xf numFmtId='164' fontId='0' fillId='3' borderId='0' xfId='0' applyNumberFormat='1' applyFill='1' applyAlignment='1'><alignment vertical='top' wrapText='1'/></xf>
          </cellXfs>
          <cellStyles count='1'><cellStyle name='Normal' xfId='0' builtinId='0'/></cellStyles>
        </styleSheet>
        """;

    static Import read(MultipartFile file) {
        Map<String, List<LessonExcel.Cells>> workbook;
        try {
            workbook = LessonExcel.readTables(file, SCHEMA.stream().map(Sheet::name).toList(), 64);
        } catch (RoomError error) {
            String message = "EXCEL_TOO_LARGE".equals(error.code)
                ? "Tệp vượt 5 MB hoặc vượt 1000 dòng dữ liệu trong một sheet."
                : "Chọn tệp Excel .xlsx hợp lệ.";
            throw new Invalid(List.of(new Issue("Workbook", 1, "file", message)));
        }
        var issues = new ArrayList<Issue>();
        var tables = new LinkedHashMap<String, List<Row>>();
        var locations = new LinkedHashMap<Ref, Location>();
        for (Sheet sheet : SCHEMA) {
            var rows = workbook.get(sheet.name());
            if (rows == null && !sheet.content()) {
                issues.add(new Issue(sheet.name(), 1, sheet.key(), "Thiếu sheet."));
            }
            tables.put(sheet.name(), parse(sheet, rows, locations, issues));
        }
        List<Row> info = tables.remove("Curriculum");
        if (info.size() != 1 && issues.isEmpty()) {
            issues.add(new Issue("Curriculum", 2, "curriculum_code", "Cần đúng một dòng giáo trình."));
        }
        if (!issues.isEmpty()) throw new Invalid(issues);
        String fingerprint = info.getFirst().get(PDF_SOURCE).toLowerCase(java.util.Locale.ROOT);
        if (!fingerprint.isEmpty()) tables.computeIfPresent("Vocabulary", (name, vocabulary) -> vocabulary.stream().map(row -> {
            if (PDF_FIELDS.stream().allMatch(field -> row.get(field).isEmpty())) return row;
            var fields = new LinkedHashMap<>(row.fields());
            fields.put(PDF_HASH, fingerprint);
            return new Row(fields, row.lessons());
        }).toList());
        return new Import(new Book(0, info.getFirst(), tables), locations);
    }

    private static List<Row> parse(Sheet sheet, List<LessonExcel.Cells> rows, Map<Ref, Location> locations, List<Issue> issues) {
        if (rows == null || (rows.isEmpty() && sheet.content())) return List.of();
        var headers = new LinkedHashMap<String, Integer>();
        if (!rows.isEmpty() && rows.getFirst().number() == 1) {
            var names = rows.getFirst().values();
            for (int i = 0; i < names.size(); i++) {
                String name = Curriculum.text(names.get(i));
                if (!sheet.columns().contains(name)) continue;
                if (headers.putIfAbsent(name, i) != null) issues.add(new Issue(sheet.name(), 1, name, "Cột bị trùng."));
            }
        }
        for (String field : sheet.columns()) {
            if (sheet.required().contains(field) && !headers.containsKey(field)) {
                issues.add(new Issue(sheet.name(), 1, field, "Thiếu cột bắt buộc."));
            }
        }
        if (!headers.keySet().containsAll(sheet.required())) return List.of();
        var parsed = new LinkedHashMap<String, Row>();
        for (var cells : rows.subList(1, rows.size())) {
            var fields = new LinkedHashMap<String, String>();
            headers.forEach((name, index) -> fields.put(name, Curriculum.text(cells.values().get(index))));
            String lesson = fields.getOrDefault("lesson_code", "");
            if (sheet.content() && !CODE.matcher(lesson).matches()) {
                issues.add(new Issue(sheet.name(), cells.number(), "lesson_code", "Thiếu mã bài học hoặc mã không hợp lệ."));
            }
            var row = Curriculum.row(sheet, fields, sheet.content() ? List.of(lesson) : List.of());
            Curriculum.validateRow(sheet, row, cells.number(), issues);
            String code = row.get(sheet.key());
            Row previous = parsed.get(code);
            if (previous == null) {
                parsed.put(code, row);
                locations.put(new Ref(sheet.name(), code), new Location(sheet.name(), cells.number()));
            } else if (sheet.content() && previous.fields().equals(row.fields()) && !previous.lessons().contains(lesson)) {
                var links = new ArrayList<>(previous.lessons());
                links.add(lesson);
                parsed.put(code, new Row(row.fields(), List.copyOf(links)));
            } else {
                issues.add(new Issue(sheet.name(), cells.number(), sheet.key(), "Mã trùng hoặc có nội dung khác với dòng cùng mã."));
            }
            if (sheet.content()) locations.put(new Ref(sheet.name(), code + "/" + lesson), new Location(sheet.name(), cells.number()));
        }
        return List.copyOf(parsed.values());
    }

    static Preview merge(Import imported, Book current) {
        Book uploaded = imported.book();
        var tables = new LinkedHashMap<String, List<Row>>();
        var counts = new LinkedHashMap<String, Count>();
        var additions = new ArrayList<Addition>();
        var changes = new ArrayList<Change>();
        Row info = uploaded.info();
        if (current == null) {
            counts.put("Curriculum", new Count(1, 0));
            additions.add(new Addition("Curriculum", uploaded.code(), info.get("title")));
        } else {
            info = mergeRow(SCHEMA.getFirst(), current.info(), info, changes);
            counts.put("Curriculum", new Count(0, info.equals(current.info()) ? 0 : 1));
        }
        for (Sheet sheet : SCHEMA.subList(1, SCHEMA.size())) {
            var rows = new LinkedHashMap<String, Row>();
            if (current != null) current.rows(sheet.name()).forEach(row -> rows.put(row.get(sheet.key()), row));
            int added = 0;
            int updated = 0;
            for (Row row : uploaded.rows(sheet.name())) {
                String key = row.get(sheet.key());
                Row before = rows.get(key);
                if (before == null) {
                    added++;
                    rows.put(key, row);
                    String label = switch (sheet.name()) {
                        case "Vocabulary", "Phonics" -> row.get("word");
                        case "Sentences" -> row.get("prompt");
                        default -> row.get("title");
                    };
                    additions.add(new Addition(sheet.name(), key, label));
                } else {
                    Row after = mergeRow(sheet, before, row, changes);
                    if (!before.equals(after)) updated++;
                    rows.put(key, after);
                }
            }
            counts.put(sheet.name(), new Count(added, updated));
            tables.put(sheet.name(), List.copyOf(rows.values()));
        }
        Book result = new Book(current == null ? 0 : current.revision(), info, Map.copyOf(tables));
        var issues = new ArrayList<Issue>();
        references(result, imported.locations(), issues);
        if (!issues.isEmpty()) throw new Invalid(issues);
        return new Preview(normalize(result), counts, additions, changes);
    }

    private static Row mergeRow(Sheet sheet, Row before, Row incoming, List<Change> changes) {
        var fields = new LinkedHashMap<>(before.fields());
        String code = before.get(sheet.key());
        for (String field : sheet.editable()) {
            String next = incoming.get(field);
            if (next.isEmpty() || next.equals(before.get(field)) || PDF_FIELDS.contains(field) || field.equals(PDF_HASH)) continue;
            if (field.equals("image_key") && !before.get(field).isEmpty()) {
                changes.add(new Change(sheet.name(), code, field, before.get(field), before.get(field)));
                continue;
            }
            changes.add(new Change(sheet.name(), code, field, before.get(field), next));
            fields.put(field, next);
        }
        if (sheet.name().equals("Vocabulary")) applyPdfMetadata(before, incoming.fields(), incoming.get(PDF_HASH), fields, changes);
        var links = new LinkedHashSet<>(before.lessons());
        if (links.addAll(incoming.lessons())) {
            changes.add(new Change(sheet.name(), code, "lesson_code", String.join(", ", before.lessons()), String.join(", ", links)));
        }
        return new Row(Map.copyOf(fields), List.copyOf(links));
    }

    static MetadataPreview metadata(MultipartFile file, Book current, String hash) {
        var workbook = LessonExcel.readTables(file, List.of("Curriculum", "Units", "Lessons", "Vocabulary"), 64);
        var info = records("Curriculum", workbook);
        if (info.size() != 1 || !current.code().equals(info.getFirst().fields().get("curriculum_code")))
            throw new Invalid(List.of(new Issue("Curriculum", 2, "curriculum_code", "Mã giáo trình trong Excel phải khớp giáo trình đang mở.")));
        String declared = info.getFirst().fields().getOrDefault(PDF_SOURCE, "").toLowerCase(java.util.Locale.ROOT);
        String fingerprint = hash == null ? declared : hash;
        if (!fingerprint.isEmpty() && !fingerprint.matches("[a-f0-9]{64}") ||
            hash != null && !declared.isEmpty() && !declared.equals(hash))
            throw new Invalid(List.of(new Issue("Curriculum", 2, PDF_SOURCE, "Phiên bản PDF đã chọn không khớp thông tin nguồn trong Excel.")));

        var existingLessons = new LinkedHashMap<String, String>();
        current.rows("Lessons").forEach(row -> existingLessons.put(row.get("lesson_code"), row.get("unit_code")));
        var conflictingLessons = new LinkedHashSet<String>();
        for (var line : records("Lessons", workbook)) {
            String lesson = line.fields().getOrDefault("lesson_code", "");
            String unit = line.fields().getOrDefault("unit_code", "");
            if (!unit.isEmpty() && !unit.equals(existingLessons.get(lesson))) conflictingLessons.add(lesson);
        }
        var byCode = new LinkedHashMap<String, List<SourceLine>>();
        for (var line : records("Vocabulary", workbook)) {
            if (PDF_FIELDS.stream().noneMatch(field -> !line.fields().getOrDefault(field, "").isEmpty())) continue;
            byCode.computeIfAbsent(line.fields().getOrDefault("vocabulary_code", ""), unused -> new ArrayList<>()).add(line);
        }
        var skipped = new ArrayList<Issue>();
        var changes = new ArrayList<Change>();
        var known = new LinkedHashSet<String>();
        var rows = new ArrayList<Row>();
        for (Row row : current.rows("Vocabulary")) {
            String code = row.get("vocabulary_code");
            known.add(code);
            var lines = byCode.getOrDefault(code, List.of());
            var additions = new LinkedHashMap<String, String>();
            boolean ambiguous = false;
            for (var line : lines) {
                String lesson = line.fields().getOrDefault("lesson_code", "");
                if (!row.lessons().contains(lesson) || !existingLessons.containsKey(lesson) || conflictingLessons.contains(lesson)) {
                    ambiguous = true;
                    break;
                }
                for (String field : PDF_FIELDS) {
                    String value = line.fields().getOrDefault(field, "");
                    if (value.isEmpty()) continue;
                    String prior = additions.putIfAbsent(field, value);
                    if (prior != null && !prior.equals(value)) ambiguous = true;
                }
            }
            if (ambiguous) {
                lines.forEach(line -> skipped.add(skip(line, code, "Bài học hoặc chủ đề không khớp, hoặc các dòng cùng mã có thông tin khác nhau.")));
                rows.add(row);
                continue;
            }
            var fields = new LinkedHashMap<>(row.fields());
            applyPdfMetadata(row, additions, fingerprint, fields, changes);
            rows.add(new Row(fields, row.lessons()));
        }
        byCode.forEach((code, lines) -> {
            if (!known.contains(code)) lines.forEach(line -> skipped.add(skip(line, code, "Không có từ vựng mang mã này trong giáo trình.")));
        });
        var tables = new LinkedHashMap<>(current.tables());
        tables.put("Vocabulary", List.copyOf(rows));
        return new MetadataPreview(normalize(new Book(current.revision(), current.info(), tables)), changes, skipped);
    }

    private static void applyPdfMetadata(Row before, Map<String, String> incoming, String fingerprint,
                                         Map<String, String> fields, List<Change> changes) {
        if (PDF_FIELDS.stream().allMatch(field -> incoming.getOrDefault(field, "").isEmpty())) return;
        boolean keepRegion = CROP_FIELDS.stream().anyMatch(field -> !before.get(field).isEmpty()) &&
            CurriculumPdf.Crop.from(incoming) == null;
        String code = before.get("vocabulary_code");
        boolean changed = false;
        for (String field : PDF_FIELDS) {
            if (keepRegion && (field.equals("pdf_page") || CROP_FIELDS.contains(field))) continue;
            String value = incoming.getOrDefault(field, "");
            if (value.isEmpty() || value.equals(before.get(field))) continue;
            fields.put(field, value);
            changes.add(new Change("Vocabulary", code, field, before.get(field), value));
            changed = true;
        }
        String version = keepRegion ? before.get(PDF_HASH) : !fingerprint.isEmpty() ? fingerprint : changed ? "" : before.get(PDF_HASH);
        if (!version.equals(before.get(PDF_HASH))) {
            fields.put(PDF_HASH, version);
            changes.add(new Change("Vocabulary", code, PDF_HASH, before.get(PDF_HASH), version));
        }
    }

    private record SourceLine(int number, Map<String, String> fields) {}

    private static Issue skip(SourceLine line, String code, String reason) {
        return new Issue("Vocabulary", line.number(), "vocabulary_code", (code.isEmpty() ? "Thiếu mã. " : code + " · ") + reason);
    }

    private static List<SourceLine> records(String sheet, Map<String, List<LessonExcel.Cells>> workbook) {
        var source = workbook.getOrDefault(sheet, List.of());
        if (source.isEmpty() || source.getFirst().number() != 1) return List.of();
        var columns = new LinkedHashMap<String, Integer>();
        List<String> header = source.getFirst().values();
        for (int index = 0; index < header.size(); index++) {
            String name = text(header.get(index));
            if (!name.isEmpty() && columns.putIfAbsent(name, index) != null &&
                (name.endsWith("_code") || name.equals(PDF_SOURCE) || PDF_FIELDS.contains(name)))
                throw new Invalid(List.of(new Issue(sheet, 1, name, "Cột bị trùng.")));
        }
        return source.subList(1, source.size()).stream().map(line -> {
            var fields = new LinkedHashMap<String, String>();
            columns.forEach((name, index) -> fields.put(name, index < line.values().size() ? text(line.values().get(index)) : ""));
            return new SourceLine(line.number(), fields);
        }).toList();
    }

    static byte[] template() {
        return workbook(Map.of(), true);
    }

    static byte[] workbook(Map<String, List<List<String>>> data) {
        return workbook(data, false);
    }

    private static byte[] workbook(Map<String, List<List<String>>> data, boolean template) {
        var bytes = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(bytes, StandardCharsets.UTF_8)) {
            var types = new StringBuilder();
            var sheets = new StringBuilder();
            var relationships = new StringBuilder();
            int index = 0;
            for (Sheet sheet : SCHEMA) {
                index++;
                String path = "worksheets/sheet" + index + ".xml";
                types.append("<Override PartName='/xl/").append(path)
                    .append("' ContentType='application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'/>");
                sheets.append("<sheet name='").append(sheet.name()).append("' sheetId='").append(index)
                    .append("' r:id='rId").append(index).append("'/>");
                relationships.append(relationship(index, "worksheet", path));
                if (template) {
                    entry(zip, "xl/" + path, templateSheet(sheet));
                    continue;
                }
                var rows = new StringBuilder();
                appendRow(rows, 1, sheet.columns());
                int number = 1;
                for (List<String> row : data.getOrDefault(sheet.name(), List.of())) appendRow(rows, ++number, row);
                entry(zip, "xl/" + path, "<worksheet xmlns='" + MAIN + "'><sheetData>" + rows + "</sheetData></worksheet>");
            }
            if (template) {
                types.append("<Override PartName='/xl/styles.xml' ContentType='application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml'/>");
                relationships.append(relationship(index + 1, "styles", "styles.xml"));
                entry(zip, "xl/styles.xml", TEMPLATE_STYLES);
            }
            entry(zip, "[Content_Types].xml", "<Types xmlns='http://schemas.openxmlformats.org/package/2006/content-types'>"
                + "<Default Extension='rels' ContentType='application/vnd.openxmlformats-package.relationships+xml'/>"
                + "<Default Extension='xml' ContentType='application/xml'/>"
                + "<Override PartName='/xl/workbook.xml' ContentType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'/>"
                + types + "</Types>");
            entry(zip, "_rels/.rels", "<Relationships xmlns='" + PACKAGE + "'>"
                + relationship(1, "officeDocument", "xl/workbook.xml") + "</Relationships>");
            entry(zip, "xl/_rels/workbook.xml.rels", "<Relationships xmlns='" + PACKAGE + "'>" + relationships + "</Relationships>");
            String views = template ? "<bookViews><workbookView/></bookViews>" : "";
            entry(zip, "xl/workbook.xml", "<workbook xmlns='" + MAIN + "' xmlns:r='" + REL + "'>" + views + "<sheets>" + sheets + "</sheets></workbook>");
        } catch (IOException failure) {
            throw LessonStore.storageError();
        }
        return bytes.toByteArray();
    }


    private static String templateSheet(Sheet sheet) {
        var xml = new StringBuilder("<worksheet xmlns='").append(MAIN).append("'>");
        xml.append("""
            <sheetViews><sheetView showGridLines='0' workbookViewId='0'>
              <pane ySplit='1' topLeftCell='A2' activePane='bottomLeft' state='frozen'/>
              <selection pane='bottomLeft' activeCell='A2' sqref='A2'/>
            </sheetView></sheetViews><cols>
            """);
        var columns = sheet.columns();
        for (int index = 0; index < columns.size(); index++) {
            String column = columns.get(index);
            xml.append("<col min='").append(index + 1).append("' max='").append(index + 1)
                .append("' width='").append(COLUMN_WIDTHS.getOrDefault(column, 20)).append("' customWidth='1' style='")
                .append(templateStyle(column)).append("'/>");
        }
        xml.append("</cols><sheetData><row r='1' ht='28' customHeight='1'>");
        for (int index = 0; index < columns.size(); index++) {
            xml.append("<c r='").append((char) ('A' + index)).append("1' s='").append(HEADER_STYLE)
                .append("' t='inlineStr'><is><t>").append(columns.get(index)).append("</t></is></c>");
        }
        xml.append("</row>");
        for (int number = 2; number <= TEMPLATE_INPUT_ROWS + 1; number++) {
            xml.append("<row r='").append(number).append("'>");
            for (int index = 0; index < columns.size(); index++) {
                xml.append("<c r='").append((char) ('A' + index)).append(number).append("' s='")
                    .append(templateStyle(columns.get(index))).append("'/>");
            }
            xml.append("</row>");
        }
        return xml.append("</sheetData></worksheet>").toString();
    }

    private static int templateStyle(String column) {
        if (column.startsWith("crop_")) return CROP_STYLE;
        if (column.endsWith("_code") || column.equals("image_key") || column.equals(PDF_SOURCE)) return TEXT_STYLE;
        return BODY_STYLE;
    }

    private static String relationship(int index, String type, String target) {
        return "<Relationship Id='rId" + index + "' Type='" + REL + "/" + type + "' Target='" + target + "'/>";
    }

    private static void appendRow(StringBuilder xml, int number, List<String> row) {
        xml.append("<row r='").append(number).append("'>");
        for (String value : row) {
            xml.append("<c t='inlineStr'><is><t xml:space='preserve'>")
                .append(value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")).append("</t></is></c>");
        }
        xml.append("</row>");
    }

    private static void entry(ZipOutputStream zip, String name, String xml) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(xml.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }
}
