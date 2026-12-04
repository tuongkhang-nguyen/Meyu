package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.zip.ZipFile;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import org.springframework.web.multipart.MultipartFile;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.xml.sax.SAXException;

final class LessonExcel {
    private static final int MAX_BYTES = 5 * 1024 * 1024;
    private static final int MAX_ROWS = 1000;
    private static final String SHEET = "Tu_vung";
    private static final String REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private static final String STRICT_REL = "http://purl.oclc.org/ooxml/officeDocument/relationships";
    private static final List<String> HEADER = List.of("Từ tiếng Anh", "Nghĩa tiếng Việt", "Câu cô đọc qua Meet");

    record Row(int number, String word, String meaning, String readPrompt) {}
    record Cells(int number, List<String> values) {}

    private LessonExcel() {}

    static List<Row> read(MultipartFile file) {
        var tables = readTables(file, List.of(SHEET), 3);
        var rows = tables.get(SHEET);
        if (rows == null) throw invalid("EXCEL_SHEET");
        if (rows.isEmpty() || rows.getFirst().number() != 1 || !HEADER.equals(rows.getFirst().values().stream()
            .map(value -> Normalizer.normalize(value.strip(), Normalizer.Form.NFC)).toList())) throw invalid("EXCEL_HEADER");
        var result = rows.stream().skip(1).map(row -> new Row(row.number(), row.values().get(0),
            row.values().get(1), row.values().get(2))).toList();
        if (result.isEmpty()) throw invalid("EXCEL_EMPTY");
        return result;
    }

    static Map<String, List<Cells>> readTables(MultipartFile file, List<String> names, int width) {
        String filename = file.getOriginalFilename();
        if (file.isEmpty() || filename == null || !filename.toLowerCase(Locale.ROOT).endsWith(".xlsx")) {
            throw invalid("EXCEL_FORMAT");
        }
        if (file.getSize() > MAX_BYTES) throw invalid("EXCEL_TOO_LARGE");
        try {
            var path = Files.createTempFile("quest-workbook-", ".xlsx");
            try {
                file.transferTo(path);
                try (ZipFile workbook = new ZipFile(path.toFile())) {
                    return readSheets(workbook, names, width);
                }
            } finally {
                Files.deleteIfExists(path);
            }
        } catch (IOException | SAXException | IllegalArgumentException failure) {
            throw invalid("EXCEL_FORMAT");
        }
    }

    private static Map<String, List<Cells>> readSheets(ZipFile workbook, List<String> names, int width) throws IOException, SAXException {
        Element book = xml(workbook, "xl/workbook.xml");
        var relations = children(xml(workbook, "xl/_rels/workbook.xml.rels"), "Relationship");
        var shared = relations.stream().filter(item -> item.getAttribute("Type").endsWith("/sharedStrings")).findFirst();
        List<String> strings = new ArrayList<>();
        if (shared.isPresent()) {
            for (Element text : children(xml(workbook, internalPath(shared.get())), "si")) {
                strings.add(richText(text));
            }
        }

        var tables = new LinkedHashMap<String, List<Cells>>();
        for (Element sheet : children(child(book, "sheets"), "sheet")) {
            String name = sheet.getAttribute("name");
            if (!names.contains(name)) continue;
            if (tables.containsKey(name)) throw invalid("EXCEL_FORMAT");
            String relation = sheet.getAttributeNS(REL, "id");
            String id = relation.isEmpty() ? sheet.getAttributeNS(STRICT_REL, "id") : relation;
            Element target = relations.stream().filter(item -> item.getAttribute("Id").equals(id))
                .filter(item -> item.getAttribute("Type").endsWith("/worksheet")).findFirst()
                .orElseThrow(() -> invalid("EXCEL_FORMAT"));
            tables.put(name, readRows(child(xml(workbook, internalPath(target)), "sheetData"), strings, width));
        }
        return tables;
    }

    private static List<Cells> readRows(Element data, List<String> strings, int width) {
        List<Cells> result = new ArrayList<>();
        int number = 0;
        for (Element row : children(data, "row")) {
            String rowNumber = row.getAttribute("r");
            int next = rowNumber.isEmpty() ? number + 1 : Integer.parseInt(rowNumber);
            if (next <= number) throw invalid("EXCEL_FORMAT");
            number = next;
            String[] values = readCells(row, strings, width);
            if (Arrays.stream(values).anyMatch(value -> !value.isBlank())) {
                result.add(new Cells(number, List.of(values)));
                if (result.size() > MAX_ROWS + 1) throw invalid("EXCEL_TOO_LARGE");
            }
        }
        return result;
    }

    private static String[] readCells(Element row, List<String> strings, int width) {
        String[] values = new String[width];
        Arrays.fill(values, "");
        int index = -1;
        for (Element cell : children(row, "c")) {
            String ref = cell.getAttribute("r");
            if (ref.isEmpty()) {
                index++;
            } else {
                int column = 0;
                int i = 0;
                while (i < ref.length() && ref.charAt(i) >= 'A' && ref.charAt(i) <= 'Z' && column <= width) {
                    column = column * 26 + ref.charAt(i++) - 'A' + 1;
                }
                if (column < 1 || column > width || i == ref.length() || !Character.isDigit(ref.charAt(i))) continue;
                index = column - 1;
            }
            if (index >= values.length) continue;
            Element value = child(cell, "v");
            String text = value == null ? "" : value.getTextContent();
            values[index] = switch (cell.getAttribute("t")) {
                case "s" -> sharedString(strings, text);
                case "inlineStr" -> richText(child(cell, "is"));
                default -> text;
            };
        }
        return values;
    }

    private static String sharedString(List<String> strings, String text) {
        int index = Integer.parseInt(text);
        if (index < 0 || index >= strings.size()) throw invalid("EXCEL_FORMAT");
        return strings.get(index);
    }

    private static String richText(Element cell) {
        if (cell == null) return "";
        Element text = child(cell, "t");
        if (text != null) return text.getTextContent();
        var result = new StringBuilder();
        for (Element run : children(cell, "r")) {
            text = child(run, "t");
            if (text != null) result.append(text.getTextContent());
        }
        return result.toString();
    }

    private static String internalPath(Element relation) {
        String target = relation.getAttribute("Target");
        String path = target.startsWith("/") ? target.substring(1) : "xl/" + target;
        if (!path.startsWith("xl/") || path.contains("..") || path.contains("\\")
            || "External".equals(relation.getAttribute("TargetMode"))) throw invalid("EXCEL_FORMAT");
        return path;
    }

    private static Element xml(ZipFile workbook, String path) throws IOException, SAXException {
        var entry = workbook.getEntry(path);
        if (entry == null || entry.isDirectory()) throw invalid("EXCEL_FORMAT");
        if (entry.getSize() > MAX_BYTES) throw invalid("EXCEL_TOO_LARGE");
        byte[] bytes;
        try (var stream = workbook.getInputStream(entry)) {
            bytes = stream.readNBytes(MAX_BYTES + 1);
        }
        if (bytes.length > MAX_BYTES) throw invalid("EXCEL_TOO_LARGE");
        try {
            var factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
            return factory.newDocumentBuilder().parse(new ByteArrayInputStream(bytes)).getDocumentElement();
        } catch (ParserConfigurationException failure) {
            throw new IllegalStateException("Cannot initialize Excel XML parser", failure);
        }
    }

    private static List<Element> children(Element parent, String name) {
        List<Element> result = new ArrayList<>();
        if (parent == null) return result;
        for (Node node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
            if (node instanceof Element element && name.equals(element.getLocalName())) result.add(element);
        }
        return result;
    }

    private static Element child(Element parent, String name) {
        if (parent == null) return null;
        for (Node node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
            if (node instanceof Element element && name.equals(element.getLocalName())) return element;
        }
        return null;
    }

    private static RoomError invalid(String code) {
        return new RoomError(BAD_REQUEST, code);
    }
}
