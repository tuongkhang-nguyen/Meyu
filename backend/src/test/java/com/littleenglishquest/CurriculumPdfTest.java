package com.littleenglishquest;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.IOException;
import java.io.SequenceInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

class CurriculumPdfTest {
    @TempDir Path root;
    private final JsonMapper json = JsonMapper.builder().findAndAddModules().build();
    private final MutableClock clock = new MutableClock();

    @Test
    void matchesPhrasesAndUnitOccurrencesOnCroppedRotatedPages() throws Exception {
        var session = setup(new LessonImages(root.toString()));
        var result = preview(session, null, null, null);
        var one = match(result, "toy-one");
        var two = match(result, "toy-two");
        assertEquals(1, one.candidates().getFirst().page());
        assertEquals(2, two.candidates().getFirst().page());
        assertEquals(CurriculumPdf.Status.NEEDS_REVIEW, one.status());
        assertEquals(2, one.candidates().size());
        assertNotEquals(one.candidates().getFirst().id(), two.candidates().getFirst().id());
        var translucent = ImageIO.read(new ByteArrayInputStream(session.image("teacher", "demo", result.id(), one.candidates().getFirst().id())));
        assertTrue(translucent.getColorModel().hasAlpha());
        assertEquals(0, translucent.getRGB(0, 0) >>> 24);
        assertEquals(CurriculumPdf.Status.NOT_FOUND, match(result, "car").status());
        assertEquals(CurriculumPdf.Status.ALREADY_HAS_IMAGE, match(result, "old").status());
        assertEquals(2, result.textPages());
        var scoped = previewAfterCancel(session, result, "unit2", 2, 2);
        assertEquals(List.of("toy-two"), scoped.matches().stream().map(row -> row.term().code()).toList());
        assertEquals(2, scoped.matches().getFirst().candidates().getFirst().page());
    }

    @Test
    void savesASharperCopyOnlyWhenItMatchesTheReviewedPictureAndKeepsTheOriginal() throws Exception {
        var images = new LessonImages(root.toString());
        var session = setup(images);
        var scanned = preview(session, "unit1", 3, 3);
        var candidate = session.crop("teacher", "demo", scanned.id(),
            new CurriculumPdfImports.CropPick("toy-one", new CurriculumPdf.Crop(3, .15, .16, .32, .32)));
        var pick = new CurriculumPdfImports.Pick("toy-one", candidate.id());
        var chosen = new CurriculumPdfImports.Pick("toy-one", candidate.id(), null, true);
        var reviewed = ImageIO.read(new ByteArrayInputStream(session.image("teacher", "demo", scanned.id(), candidate.id())));
        int width = 1000, height = Math.round(1000f * reviewed.getHeight() / reviewed.getWidth());
        if (height > 1000) { width = Math.round(1000f * reviewed.getWidth() / reviewed.getHeight()); height = 1000; }
        byte[] sharper = blankPng(width, height);

        assertEquals("PDF_CANDIDATE", assertThrows(RoomError.class, () -> session.commit("teacher", "demo", scanned.id(),
            new CurriculumPdfImports.Confirm(scanned.revision(), false, List.of(chosen)))).code);
        for (byte[] wrong : List.of(blankPng(width, height / 2), blankPng(20, 20), blankPng(1200, 1200), new byte[] {1, 2, 3}))
            assertEquals("PDF_CANDIDATE", assertThrows(RoomError.class, () ->
                session.enhance("teacher", "demo", scanned.id(), pick, wrong)).code);
        assertEquals("PDF_SESSION", assertThrows(RoomError.class, () ->
            session.enhance("other", "demo", scanned.id(), pick, sharper)).code);

        session.enhance("teacher", "demo", scanned.id(), pick, sharper);
        var saved = session.commit("teacher", "demo", scanned.id(),
            new CurriculumPdfImports.Confirm(scanned.revision(), false, List.of(chosen)));
        var row = saved.book().rows("Vocabulary").getFirst();
        assertEquals("0.15", row.get("crop_x"));
        var stored = ImageIO.read(root.resolve("images").resolve(row.get("image_key") + ".png").toFile());
        assertEquals(width, stored.getWidth());
        var original = java.util.regex.Pattern.compile("\"originalId\"\\s*:\\s*\"([^\"]+)\"")
            .matcher(java.nio.file.Files.readString(root.resolve("curriculum-images.json")));
        assertTrue(original.find());
        assertTrue(LessonImages.exists(root.resolve("images"), java.util.UUID.fromString(original.group(1))));
    }

    private static byte[] blankPng(int width, int height) throws Exception {
        var output = new java.io.ByteArrayOutputStream();
        ImageIO.write(new java.awt.image.BufferedImage(width, height, java.awt.image.BufferedImage.TYPE_INT_ARGB), "PNG", output);
        return output.toByteArray();
    }

    @Test
    void bindsPreviewAndManualCropToOwnerAndRevisionAndKeepsImagesAfterRestart() throws Exception {
        var images = new LessonImages(root.toString());
        var session = setup(images);
        var scanned = preview(session, "unit1", 3, 3);
        assertEquals(0, scanned.textPages());
        var crop = new CurriculumPdf.Crop(3, .15, .16, .32, .32);
        var page = ImageIO.read(new ByteArrayInputStream(session.page("teacher", "demo", scanned.id(), 3)));
        assertTrue(page.getWidth() <= 1850);
        var candidate = session.crop("teacher", "demo", scanned.id(), new CurriculumPdfImports.CropPick("toy-one", crop));
        var pick = new CurriculumPdfImports.Pick("toy-one", candidate.id());
        assertEquals("PDF_SESSION", assertThrows(RoomError.class, () ->
            session.image("other", "demo", scanned.id(), candidate.id())).code);
        assertEquals("PDF_CANDIDATE", assertThrows(RoomError.class, () ->
            session.commit("teacher", "demo", scanned.id(), new CurriculumPdfImports.Confirm(scanned.revision(), false,
                List.of(new CurriculumPdfImports.Pick("car", candidate.id()))))).code);
        assertEquals("", store(images).get("demo").rows("Vocabulary").getFirst().get("image_key"));
        var saved = session.commit("teacher", "demo", scanned.id(), new CurriculumPdfImports.Confirm(scanned.revision(), false, List.of(pick)));
        assertEquals(1, saved.newImages());
        var restarted = store(new LessonImages(root.toString()));
        var key = saved.book().rows("Vocabulary").getFirst().get("image_key");
        assertNotNull(restarted.picture(key, restarted.uploadedImageIds()));
        assertEquals("Giữ nguyên", restarted.get("demo").rows("Vocabulary").getFirst().get("meaning"));

        assertEquals("0.15", restarted.get("demo").rows("Vocabulary").getFirst().get("crop_x"));
        assertEquals(64, restarted.get("demo").rows("Vocabulary").getFirst().get(Curriculum.PDF_HASH).length());
        var replacing = session.reanalyze("teacher", "demo", scanned.id(), new CurriculumPdfImports.Scope("unit1", 3, 3, true));
        var same = session.crop("teacher", "demo", replacing.id(), new CurriculumPdfImports.CropPick("toy-one", crop));
        var again = session.commit("teacher", "demo", replacing.id(), new CurriculumPdfImports.Confirm(replacing.revision(), true,
            List.of(new CurriculumPdfImports.Pick("toy-one", same.id()))));
        assertEquals(0, again.newImages());
        assertEquals(1, again.reusedImages());
        assertEquals(0, again.updated());

        var cancelled = preview(session, null, 1, 1);
        session.cancel("teacher", "demo", cancelled.id());
        assertEquals("PDF_SESSION", assertThrows(RoomError.class, () -> session.page("teacher", "demo", cancelled.id(), 1)).code);
        var stale = preview(session, "unit2", 2, 2);
        var store = store(images);
        var book = store.get("demo");
        var fields = new LinkedHashMap<>(book.info().fields());
        fields.put("title", "Changed");
        store.save(new Curriculum.Book(book.revision(), new Curriculum.Row(fields, List.of()), book.tables()));
        var stalePick = new CurriculumPdfImports.Pick("toy-two", stale.matches().getFirst().candidates().getFirst().id());
        assertEquals("CURRICULUM_CHANGED", assertThrows(RoomError.class, () -> session.commit("teacher", "demo", stale.id(),
            new CurriculumPdfImports.Confirm(stale.revision(), false, List.of(stalePick)))).code);
        clock.now = clock.now.plus(Duration.ofMinutes(31));
        assertEquals("PDF_SESSION", assertThrows(RoomError.class, () -> session.page("teacher", "demo", stale.id(), 2)).code);
    }

    @Test
    void savesTheFullFirstPageOnlyOnOptInAndKeepsItThroughRestart() throws Exception {
        var images = new LessonImages(root.toString());
        var store = store(images);
        try (var service = setup(images)) {
            var first = preview(service, "unit2", 2, 2);
            assertEquals(List.of(2), first.analyzedPages());
            assertTrue(first.coverAvailable());
            assertFalse(first.hasCover());
            byte[] png = service.cover("teacher", "demo", first.id());
            var cover = ImageIO.read(new ByteArrayInputStream(png));
            assertTrue(cover.getHeight() >= 998 && cover.getHeight() <= 1000);
            assertEquals(612d / 792, (double) cover.getWidth() / cover.getHeight(), .002);
            assertEquals(255, cover.getRGB(0, 0) >>> 24);
            assertEquals("PDF_SESSION", assertThrows(RoomError.class, () -> service.cover("other", "demo", first.id())).code);
            assertTrue(store.uploadedImageIds().isEmpty());
            service.cancel("teacher", "demo", first.id());
            assertEquals("", store.get("demo").info().get("image_key"));
            assertTrue(store.uploadedImageIds().isEmpty());

            var second = preview(service, "unit2", 2, 2);
            var saved = service.commit("teacher", "demo", second.id(),
                new CurriculumPdfImports.Confirm(second.revision(), false, List.of(), true));
            String key = saved.book().info().get("image_key");
            assertTrue(saved.coverSaved());
            assertEquals(0, saved.updated());
            assertEquals(UUID.fromString(key), store(new LessonImages(root.toString())).list().getFirst().coverId());
            assertArrayEquals(png, Files.readAllBytes(images.get(UUID.fromString(key))));

            var existing = preview(service, "unit2", 2, 2);
            assertTrue(existing.hasCover());
            var pick = new CurriculumPdfImports.Pick("toy-two", existing.matches().getFirst().candidates().getFirst().id());
            var onlyVocabulary = service.commit("teacher", "demo", existing.id(),
                new CurriculumPdfImports.Confirm(existing.revision(), false, List.of(pick)));
            assertFalse(onlyVocabulary.coverSaved());
            assertEquals(key, onlyVocabulary.book().info().get("image_key"));
        }
    }

    @Test
    void unreadableCoverStillAllowsVocabularyImport() throws Exception {
        try (var service = setup(new LessonImages(root.toString()))) {
            var preview = service.analyze("teacher", "demo", "unit2", 2, 2, false,
                new ByteArrayInputStream(pdf(false, true)));
            assertFalse(preview.coverAvailable());
            var pick = new CurriculumPdfImports.Pick("toy-two", preview.matches().getFirst().candidates().getFirst().id());
            var saved = service.commit("teacher", "demo", preview.id(),
                new CurriculumPdfImports.Confirm(preview.revision(), false, List.of(pick), true));
            assertFalse(saved.coverSaved());
            assertEquals(1, saved.updated());
            assertEquals("", saved.book().info().get("image_key"));
        }
    }

    @Test
    void reportsInvalidFilesAndRollsBackNewImagesOnBatchFailure() throws Exception {
        var images = spy(new LessonImages(root.toString()));
        var session = setup(images);
        assertEquals("PDF_FORMAT", assertThrows(RoomError.class, () ->
            session.analyze("teacher", "demo", null, null, null, false, new ByteArrayInputStream("not a PDF".getBytes()))).code);
        assertEquals("PDF_PASSWORD", assertThrows(RoomError.class, () ->
            session.analyze("teacher", "demo", null, null, null, false, new ByteArrayInputStream(pdf(true)))).code);
        assertEquals("PDF_SIZE", assertThrows(RoomError.class, () ->
            session.analyze("teacher", "demo", null, null, null, false,
                oversizedPdf())).code);
        assertEquals("PDF_RANGE", assertThrows(RoomError.class, () -> preview(session, null, 1, 5)).code);
        var plan = preview(session, null, 1, 2);
        var first = match(plan, "toy-one").candidates().getFirst();
        var second = match(plan, "toy-two").candidates().getFirst();
        doCallRealMethod().doThrow(LessonStore.storageError()).when(images).storePdfImage(any());
        assertThrows(RoomError.class, () -> session.commit("teacher", "demo", plan.id(), new CurriculumPdfImports.Confirm(plan.revision(),
            false, List.of(new CurriculumPdfImports.Pick("toy-one", first.id()), new CurriculumPdfImports.Pick("toy-two", second.id())))));
        var store = store(images);
        assertEquals(plan.revision(), store.get("demo").revision());
        assertTrue(store.uploadedImageIds().isEmpty());
        try (var files = Files.list(root.resolve("images"))) { assertEquals(1, files.count()); }
        assertNotNull(session.image("teacher", "demo", plan.id(), first.id()));
    }

    @Test
    void prefersExcelPageAndVisualRowOrderAndFallsBackOnConflictingMetadata() throws Exception {
        byte[] pdf;
        try (var document = new PDDocument(); var out = new ByteArrayOutputStream()) {
            for (int index = 0; index < 2; index++) {
                var page = new PDPage(PDRectangle.LETTER);
                document.addPage(page);
                try (var content = new PDPageContentStream(document, page)) {
                    // Deliberately paint right-to-left and bottom-to-top.
                    for (int row = 1; row >= 0; row--) for (int col = 1; col >= 0; col--) {
                        var picture = new BufferedImage(25, 25, BufferedImage.TYPE_INT_RGB);
                        var drawing = picture.createGraphics();
                        drawing.setColor(index == 1 && row == 1 && col == 0 ? Color.RED : Color.BLUE);
                        drawing.fillRect(0, 0, 25, 25);
                        drawing.dispose();
                        content.drawImage(LosslessFactory.createFromImage(document, picture), 80 + col * 170, 500 - row * 160, 80, 80);
                    }
                    text(content, 90, index == 0 ? 485 : 325, index == 0 ? "pencil" : "red pencil");
                }
            }
            document.save(out);
            pdf = out.toByteArray();
        }
        var hints = new CurriculumPdf.Hints("2", "2", "1", "red pencil", "");
        var term = new CurriculumPdf.Term("pencil", "pencil", "", "", List.of(), hints);
        var result = CurriculumPdf.analyze(pdf, null, null, List.of(term), List.of(), false);
        var match = result.matches().getFirst();
        assertEquals(CurriculumPdf.Source.EXCEL, match.source());
        assertEquals(CurriculumPdf.Status.NEEDS_REVIEW, match.status());
        var candidate = match.candidates().getFirst();
        assertEquals(2, candidate.page());
        var image = ImageIO.read(new ByteArrayInputStream(result.images().get(candidate.id())));
        assertEquals(Color.RED.getRGB(), image.getRGB(12, 12));
        var withoutHints = new CurriculumPdf.Term("pencil", "pencil", "", "", List.of(), new CurriculumPdf.Hints("", "", "", "", ""));
        var automatic = CurriculumPdf.analyze(pdf, null, null, List.of(withoutHints), List.of(), false).matches().getFirst();
        var differentEdition = new CurriculumPdf.Term("pencil", "pencil", "", "", List.of(),
            new CurriculumPdf.Hints("2", "2", "1", "red pencil", "0".repeat(64), List.of(".1", ".1", ".3", ".3")));
        var anotherWord = new CurriculumPdf.Term("other", "another word", "", "", List.of(),
            new CurriculumPdf.Hints("1", "", "", "", ""));
        var mixed = CurriculumPdf.analyze(pdf, null, null, List.of(differentEdition, anotherWord), List.of(), false);
        assertEquals(List.of(1, 2), mixed.analyzedPages());
        assertEquals(CurriculumPdf.CropStatus.SOURCE_MISMATCH, mixed.matches().getFirst().cropStatus());
        assertEquals(2, mixed.matches().getFirst().candidates().getFirst().page());
        for (var bad : List.of(
            new CurriculumPdf.Hints("99", "2", "1", "", ""),
            new CurriculumPdf.Hints("2", "2", "2", "red pencil", ""),
            new CurriculumPdf.Hints("2", "2", "1", "red pencil", "0".repeat(64)),
            new CurriculumPdf.Hints("2", "-1", "1", "", ""))) {
            var invalid = new CurriculumPdf.Term("pencil", "pencil", "", "", List.of(), bad);
            var fallback = CurriculumPdf.analyze(pdf, null, null, List.of(invalid), List.of(), false).matches().getFirst();
            assertEquals(CurriculumPdf.Source.EXCEL_CONFLICT, fallback.source());
            assertEquals(CurriculumPdf.Status.NEEDS_REVIEW, fallback.status());
            assertEquals(automatic.candidates().stream().map(CurriculumPdf.Candidate::page)
                    .filter(page -> !bad.page().equals("2") || !bad.fingerprint().isEmpty() || page == 2).toList(),
                fallback.candidates().stream().map(CurriculumPdf.Candidate::page).toList());
        }
    }

    @Test
    void selectsDistinctPdfPagesAndReusesUploadAcrossUnits() throws Exception {
        var images = new LessonImages(root.toString());
        var service = setup(images);
        var store = store(images);
        var original = store.get("demo");
        var tables = new LinkedHashMap<>(original.tables());
        var pages = java.util.Map.of("toy-one", "1", "toy-two", "2", "car", "1", "old", "128");
        tables.put("Vocabulary", original.rows("Vocabulary").stream().map(row -> {
            var fields = new LinkedHashMap<>(row.fields());
            fields.put("pdf_page", pages.get(row.get("vocabulary_code")));
            return new Curriculum.Row(fields, row.lessons());
        }).toList());
        store.save(new Curriculum.Book(original.revision(), original.info(), tables));
        var large = root.resolve("130-pages.pdf");
        try (var document = org.apache.pdfbox.Loader.loadPDF(pdf())) {
            while (document.getNumberOfPages() < 130) document.addPage(new PDPage());
            document.save(large.toFile());
        }
        try (service) {
            CurriculumPdfImports.Preview preview;
            try (var source = Files.newInputStream(large)) {
                preview = service.analyze("teacher", "demo", null, null, null, false, source);
            }
            assertEquals(130, preview.pages());
            assertEquals(List.of(1, 2), preview.analyzedPages());
            assertEquals(CurriculumPdf.Status.ALREADY_HAS_IMAGE, match(preview, "old").status());
            var unit2 = new CurriculumPdfImports.Scope("unit2", null, null, false);
            assertEquals("PDF_SESSION", assertThrows(RoomError.class,
                () -> service.reanalyze("other", "demo", preview.id(), unit2)).code);
            var second = service.reanalyze("teacher", "demo", preview.id(), unit2);
            assertEquals(preview.id(), second.id());
            assertEquals(List.of(1, 2), second.analyzedPages());
            assertEquals(preview.matches().stream().map(item -> item.term().code()).toList(),
                second.matches().stream().map(item -> item.term().code()).toList());
            assertEquals(second, service.reanalyze("teacher", "demo", preview.id(), unit2));
            assertEquals("PDF_RANGE", assertThrows(RoomError.class, () -> service.reanalyze("teacher", "demo", preview.id(),
                new CurriculumPdfImports.Scope(null, 1, 101, false))).code);
            assertEquals(second, service.reanalyze("teacher", "demo", preview.id(), unit2));
        }
        var noMetadata = new CurriculumPdf.Term("toy", "toy car", "", "", List.of(), new CurriculumPdf.Hints("", "", "", "", ""));
        var progress = new java.util.ArrayList<Integer>();
        var fallback = CurriculumPdf.analyze(large, "", null, null, List.of(noMetadata), List.of(), false, (read, total) -> {
            assertEquals(130, total);
            progress.add(read);
        });
        assertEquals(130, fallback.analyzedPages().size());
        assertEquals(java.util.stream.IntStream.rangeClosed(0, 130).boxed().toList(), progress);
        try (var document = new PDDocument(); var out = new ByteArrayOutputStream()) {
            for (int i = 0; i < 301; i++) document.addPage(new PDPage());
            document.save(out);
            assertEquals("PDF_PAGES", assertThrows(RoomError.class, () ->
                CurriculumPdf.analyze(out.toByteArray(), 1, 1, List.of(noMetadata), List.of(), false)).code);
        }
    }

    @Test
    void cropsTwoRegionsOnARotatedCropBoxWithoutTextOrEmbeddedImages() throws Exception {
        byte[] pdf;
        try (var document = new PDDocument(); var out = new ByteArrayOutputStream()) {
            var page = new PDPage(new PDRectangle(500, 400));
            page.setCropBox(new PDRectangle(100, 70, 240, 160));
            page.setRotation(90);
            document.addPage(page);
            try (var content = new PDPageContentStream(document, page)) {
                content.setNonStrokingColor(Color.RED);
                content.addRect(100, 70, 120, 80);
                content.fill();
                content.setNonStrokingColor(Color.GREEN);
                content.addRect(100, 150, 120, 80);
                content.fill();
            }
            document.save(out);
            pdf = out.toByteArray();
            var renderer = new org.apache.pdfbox.rendering.PDFRenderer(document);
            var red = new CurriculumPdf.Crop(1, .1, .1, .3, .3);
            for (int dpi : List.of(72, 160)) {
                var rendered = renderer.renderImageWithDPI(0, dpi);
                assertEquals(Color.RED.getRGB(), centerRgb(CurriculumPdf.cropImage(rendered, red)));
                rendered.flush();
            }
        }
        var hash = java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(pdf));
        var terms = List.of(
            cropTerm("red", hash, List.of(".1", ".1", ".3", ".3")),
            cropTerm("green", "", List.of(".58", ".12", ".3", ".3")),
            cropTerm("wrong-pdf", "0".repeat(64), List.of(".1", ".1", ".3", ".3")),
            cropTerm("partial", "", List.of(".1", "", ".3", ".3")),
            cropTerm("overflow", "", List.of(".7", ".1", ".4", ".3")),
            cropTerm("not-finite", "", List.of("NaN", ".1", ".3", ".3")),
            cropTerm("too-small", "", List.of("0", "0", ".001", ".3")));
        var result = CurriculumPdf.analyze(pdf, null, null, terms, List.of(), false);
        assertEquals(0, result.readableTextPages());
        assertEquals(List.of(1), result.analyzedPages());
        assertEquals(2, result.images().size());
        assertEquals(List.of("VERIFIED", "UNVERIFIED", "SOURCE_MISMATCH", "INVALID", "INVALID", "INVALID", "UNAVAILABLE"),
            result.matches().stream().map(match -> match.cropStatus().name()).toList());
        for (int i = 0; i < 2; i++) {
            var match = result.matches().get(i);
            assertEquals(CurriculumPdf.Source.COORDINATE, match.source());
            assertEquals(CurriculumPdf.Status.NEEDS_REVIEW, match.status());
            assertEquals(i == 0 ? Color.RED.getRGB() : Color.GREEN.getRGB(),
                centerRgb(result.images().get(match.candidates().getFirst().id())));
        }
        assertTrue(result.matches().subList(2, terms.size()).stream().allMatch(match -> match.candidates().isEmpty()));
        var bitmap = new BufferedImage(100, 100, BufferedImage.TYPE_INT_RGB);
        var edge = CurriculumPdf.cropImage(bitmap, new CurriculumPdf.Crop(1, .701, .701, .2990001, .2990001));
        var clipped = ImageIO.read(new ByteArrayInputStream(edge));
        assertEquals(30, clipped.getWidth());
        assertEquals(30, clipped.getHeight());
    }

    private static CurriculumPdf.Term cropTerm(String code, String hash, List<String> coordinates) {
        return new CurriculumPdf.Term(code, code, "", "", List.of(), new CurriculumPdf.Hints("1", "", "", "", hash, coordinates));
    }

    private static int centerRgb(byte[] png) throws Exception {
        var image = ImageIO.read(new ByteArrayInputStream(png));
        return image.getRGB(image.getWidth() / 2, image.getHeight() / 2);
    }

    @Test
    void reportsAnActiveUploadOnlyToItsTeacher() throws Exception {
        var uploadStarted = new java.util.concurrent.CountDownLatch(1);
        var releaseUpload = new java.util.concurrent.CountDownLatch(1);
        var request = java.util.UUID.randomUUID();
        var bytes = pdf();
        try (var service = setup(new LessonImages(root.toString())); var executor = java.util.concurrent.Executors.newSingleThreadExecutor()) {
            var future = executor.submit(() -> service.analyze("teacher", "demo", new CurriculumPdfImports.Scope(null, null, null, false),
                new ByteArrayInputStream(bytes) {
                    @Override public synchronized int read(byte[] target, int offset, int length) {
                        uploadStarted.countDown();
                        try { assertTrue(releaseUpload.await(5, java.util.concurrent.TimeUnit.SECONDS)); }
                        catch (InterruptedException failure) { throw new AssertionError(failure); }
                        return super.read(target, offset, length);
                    }
                }, request));
            try {
                assertTrue(uploadStarted.await(5, java.util.concurrent.TimeUnit.SECONDS));
                assertEquals(new CurriculumPdfImports.Progress(0, 0), service.progress("teacher", "demo", request));
                assertEquals("PDF_SESSION", assertThrows(RoomError.class, () -> service.progress("other", "demo", request)).code);
            } finally { releaseUpload.countDown(); }
            assertEquals(3, future.get(10, java.util.concurrent.TimeUnit.SECONDS).pages());
            assertEquals("PDF_SESSION", assertThrows(RoomError.class, () -> service.progress("teacher", "demo", request)).code);
        }
    }

    @Test
    void storesOnlyOriginalAndConfirmedPngAndRejectsAStalePreviewVersion() throws Exception {
        var images = new LessonImages(root.toString());
        try (var service = setup(images)) {
            var store = store(images);
            var scope = new CurriculumPdfImports.Scope("unit1", 1, 1, false, false);
            var preview = service.analyze("teacher", "demo", scope, new ByteArrayInputStream(paperPdf()), null);
            assertTrue(preview.backgrounds().isEmpty());
            var crop = new CurriculumPdf.Crop(1, .05, .06, .88, .86);
            var manual = service.crop("teacher", "demo", preview.id(), new CurriculumPdfImports.CropPick("toy-one", crop));
            assertNull(manual.background());
            var raw = service.image("teacher", "demo", preview.id(), manual.id());
            var reference = new CurriculumPdfImports.CandidateRef("toy-one", manual.id());
            var variants = service.backgrounds("teacher", "demo", preview.id(),
                new CurriculumPdfImports.BackgroundRequest(List.of(reference), ObjectImage.PaperStrength.STRONG));
            var first = variants.getFirst();
            assertEquals(CurriculumPdfImports.BackgroundStatus.PROCESSED, first.status());
            assertEquals("PDF_SESSION", assertThrows(RoomError.class, () ->
                service.backgroundImage("other", "demo", preview.id(), first.version())).code);
            var version = service.backgrounds("teacher", "demo", preview.id(),
                new CurriculumPdfImports.BackgroundRequest(List.of(reference), ObjectImage.PaperStrength.GENTLE)).getFirst();
            var bytes = service.backgroundImage("teacher", "demo", preview.id(), version.version());
            assertArrayEquals(raw, service.image("teacher", "demo", preview.id(), manual.id()));
            assertEquals("", store.get("demo").rows("Vocabulary").getFirst().get("image_key"));
            assertTrue(store.uploadedImageIds().isEmpty());
            var stale = new CurriculumPdfImports.Pick("toy-one", manual.id(), first.version());
            assertEquals("PDF_CANDIDATE", assertThrows(RoomError.class, () -> service.commit("teacher", "demo", preview.id(),
                new CurriculumPdfImports.Confirm(preview.revision(), false, List.of(stale)))).code);
            var confirmed = new CurriculumPdfImports.Pick("toy-one", manual.id(), version.version());
            var saved = service.commit("teacher", "demo", preview.id(),
                new CurriculumPdfImports.Confirm(preview.revision(), false, List.of(confirmed)));
            assertEquals(2, saved.newImages());
            assertEquals(1, saved.updated());
            var reopened = store(new LessonImages(root.toString()));
            var asset = reopened.assets().getFirst();
            assertEquals(asset.key(), reopened.get("demo").rows("Vocabulary").getFirst().get("image_key"));
            assertNotNull(asset.originalId());
            assertArrayEquals(raw, Files.readAllBytes(images.get(asset.originalId())));
            assertArrayEquals(bytes, Files.readAllBytes(images.get(asset.id())));
            var cut = ImageIO.read(images.get(asset.id()).toFile());
            assertEquals(0, cut.getRGB(0, 0) >>> 24);
            assertEquals(255, cut.getRGB(cut.getWidth() / 2, cut.getHeight() / 2) >>> 24);
            try (var files = Files.list(root.resolve("images"))) { assertEquals(3, files.count()); }
            var digest = java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(bytes));
            assertEquals(ObjectImage.Status.ORIGINAL_TRANSPARENT, images.objectImage(asset.id(), digest).status());
            var next = service.reanalyze("teacher", "demo", preview.id(), new CurriculumPdfImports.Scope("unit1", 1, 1, true));
            var before = service.crop("teacher", "demo", next.id(), new CurriculumPdfImports.CropPick("toy-one", crop));
            var recrop = new CurriculumPdf.Crop(1, .07, .07, .83, .83);
            var after = service.crop("teacher", "demo", next.id(), new CurriculumPdfImports.CropPick("toy-one", recrop));
            assertNotEquals(before.id(), after.id());
            assertEquals(CurriculumPdfImports.BackgroundStatus.PROCESSED, after.background().status());
            assertEquals("PDF_CANDIDATE", assertThrows(RoomError.class, () -> service.backgroundImage(
                "teacher", "demo", next.id(), before.background().version())).code);
            service.cancel("teacher", "demo", next.id());
            assertEquals(asset.key(), reopened.get("demo").rows("Vocabulary").getFirst().get("image_key"));
        }
    }

    private static byte[] paperPdf() throws Exception {
        try (var document = new PDDocument(); var out = new ByteArrayOutputStream()) {
            var page = new PDPage(new PDRectangle(270, 190));
            document.addPage(page);
            try (var canvas = new PDPageContentStream(document, page)) {
                canvas.setNonStrokingColor(new Color(249, 243, 229));
                canvas.addRect(0, 0, 270, 190);
                canvas.fill();
                canvas.setNonStrokingColor(Color.BLUE);
                canvas.addRect(80, 55, 112, 71);
                canvas.fill();
                canvas.setNonStrokingColor(Color.WHITE);
                canvas.addRect(100, 73, 60, 36);
                canvas.fill();
            }
            document.save(out);
            return out.toByteArray();
        }
    }

    @Test
    void reviewsLiveCandidatesAcrossAnalyzedUnitsWithoutSavingAndRejectsExpiry() throws Exception {
        var images = new LessonImages(root.toString());
        try (var service = setup(images)) {
            var first = preview(service, "unit1", 1, 1);
            var oldPick = match(first, "toy-one").candidates().getFirst();
            var second = service.reanalyze("teacher", "demo", first.id(), new CurriculumPdfImports.Scope("unit2", 2, 2, false));
            assertEquals(List.of(1, 2), second.analyzedPages());
            assertEquals(oldPick.id(), match(second, "toy-one").candidates().getFirst().id());
            var newPick = match(second, "toy-two").candidates().getFirst();
            var checks = new CurriculumPdfImports.ReviewCheck(second.revision(), false, List.of(
                new CurriculumPdfImports.Pick("toy-one", oldPick.id()), new CurriculumPdfImports.Pick("toy-two", newPick.id()),
                new CurriculumPdfImports.Pick("car", java.util.UUID.randomUUID())));
            assertEquals(List.of("toy-one", "toy-two"), service.checkReview("teacher", "demo", first.id(), checks));
            assertTrue(store(images).uploadedImageIds().isEmpty());
            assertEquals("PDF_SESSION", assertThrows(RoomError.class, () -> service.checkReview("other", "demo", first.id(), checks)).code);
            clock.now = clock.now.plus(Duration.ofMinutes(31));
            assertEquals("PDF_SESSION", assertThrows(RoomError.class, () -> service.checkReview("teacher", "demo", first.id(), checks)).code);
        }
    }

    private static InputStream oversizedPdf() {
        var header = "%PDF-1.7\n".getBytes(StandardCharsets.US_ASCII);
        return new SequenceInputStream(new ByteArrayInputStream(header), new InputStream() {
            private int remaining = CurriculumPdf.MAX_UPLOAD + 1 - header.length;
            @Override public int read() { return remaining-- > 0 ? 0 : -1; }
            @Override public int read(byte[] buffer, int offset, int length) {
                if (remaining <= 0) return -1;
                int count = Math.min(remaining, length);
                java.util.Arrays.fill(buffer, offset, offset + count, (byte) 0);
                remaining -= count;
                return count;
            }
        });
    }

    @Test
    void recoveryUsesOnlyExplicitTargetsAndPreservesOldImages() throws Exception {
        var images = new LessonImages(root.toString());
        try (var service = setup(images)) {
            var before = store(images).get("demo");
            var old = before.rows("Vocabulary").stream().filter(row -> row.get("vocabulary_code").equals("old")).findFirst().orElseThrow();
            var oldPath = images.get(UUID.fromString(old.get("image_key")));
            byte[] oldBytes = Files.readAllBytes(oldPath);
            var scope = new CurriculumPdfImports.Scope("unit1", 3, 3, true, false, List.of("old"), before.revision());
            var preview = service.analyze("teacher", "demo", scope, new ByteArrayInputStream(pdf()), null);
            assertEquals(List.of("old"), preview.matches().stream().map(match -> match.term().code()).toList());
            var candidate = service.crop("teacher", "demo", preview.id(), new CurriculumPdfImports.CropPick("old", new CurriculumPdf.Crop(3, .15, .16, .32, .32)));
            var pick = new CurriculumPdfImports.Pick("old", candidate.id());
            assertEquals("PDF_SCOPE", assertThrows(RoomError.class, () -> service.commit("teacher", "demo", preview.id(),
                new CurriculumPdfImports.Confirm(preview.revision(), true, List.of(pick), true))).code);
            assertEquals("PDF_CANDIDATE", assertThrows(RoomError.class, () -> service.commit("teacher", "demo", preview.id(),
                new CurriculumPdfImports.Confirm(preview.revision(), true, List.of(new CurriculumPdfImports.Pick("car", candidate.id()))))).code);
            var saved = service.commit("teacher", "demo", preview.id(), new CurriculumPdfImports.Confirm(preview.revision(), true, List.of(pick)));
            assertEquals(1, saved.updated());
            assertArrayEquals(oldBytes, Files.readAllBytes(oldPath));
            for (var row : before.rows("Vocabulary")) {
                if (row.get("vocabulary_code").equals("old")) continue;
                assertTrue(saved.book().rows("Vocabulary").contains(row));
            }
            assertEquals(before.info(), saved.book().info());
            assertEquals("CURRICULUM_CHANGED", assertThrows(RoomError.class, () -> service.reanalyze("teacher", "demo", preview.id(), scope)).code);
        }
    }

    @Test
    void recoveryRejectsInvalidOrOutOfScopeTargets() throws Exception {
        var images = new LessonImages(root.toString());
        try (var service = setup(images)) {
            long revision = store(images).get("demo").revision();
            for (var targets : List.of(List.<String>of(), List.of("toy-two"), List.of("old", "old"),
                java.util.stream.IntStream.range(0, 21).mapToObj(i -> "row-" + i).toList())) {
                var scope = new CurriculumPdfImports.Scope("unit1", 3, 3, true, false, targets, revision);
                assertEquals("PDF_SCOPE", assertThrows(RoomError.class, () -> service.analyze("teacher", "demo", scope,
                    new ByteArrayInputStream(pdf()), null)).code);
            }
        }
    }

    @Test
    void savesALongBookInPartsAndComesBackForWordsThatDidNotFit() throws Exception {
        int words = CurriculumPdf.MAX_CANDIDATES + 12;
        var images = new LessonImages(root.toString());
        try (var service = setup(images)) {
            var store = store(images);
            var book = store.get("demo");
            var rows = new java.util.ArrayList<Curriculum.Row>();
            for (int i = 0; i < words; i++) {
                rows.add(row(Map.of("vocabulary_code", "w" + i, "word", "word" + i, "pdf_page", Integer.toString(1 + i / 20),
                    "crop_x", Double.toString(.05 + .22 * (i % 4)), "crop_y", Double.toString(.05 + .18 * (i % 20 / 4)),
                    "crop_width", "0.2", "crop_height", "0.15"), "one"));
            }
            var tables = new LinkedHashMap<>(book.tables());
            tables.put("Vocabulary", List.copyOf(rows));
            store.save(new Curriculum.Book(book.revision(), book.info(), tables));

            var first = service.analyze("teacher", "demo", null, null, null, false, new ByteArrayInputStream(gridPdf(words)));
            assertTrue(first.limited());
            var found = first.matches().stream().filter(match -> !match.candidates().isEmpty()).toList();
            assertEquals(CurriculumPdf.MAX_CANDIDATES, found.size());
            assertTrue(first.backgrounds().stream().anyMatch(item -> item.status() == CurriculumPdfImports.BackgroundStatus.PENDING));
            var kept = first.matches().stream().filter(match -> match.candidates().isEmpty()).toList();
            assertTrue(kept.stream().allMatch(match -> match.status() == CurriculumPdf.Status.NOT_FOUND));

            long revision = first.revision();
            for (int start = 0; start < found.size(); start += 60) {
                var part = found.subList(start, start + 60);
                var refs = part.stream().map(match -> new CurriculumPdfImports.CandidateRef(match.term().code(), match.candidates().getFirst().id())).toList();
                boolean more = start + 60 < found.size();
                if (start == 60) {
                    long stale = first.revision();
                    assertEquals("CURRICULUM_CHANGED", assertThrows(RoomError.class, () -> service.commit("teacher", "demo", first.id(),
                        new CurriculumPdfImports.Confirm(stale, false, List.of(new CurriculumPdfImports.Pick(refs.getFirst().vocabulary(), refs.getFirst().candidate())), false, true))).code);
                    // A saved word cannot be saved again from the same review.
                    long now = revision;
                    assertEquals("PDF_CANDIDATE", assertThrows(RoomError.class, () -> service.commit("teacher", "demo", first.id(),
                        new CurriculumPdfImports.Confirm(now, false, List.of(new CurriculumPdfImports.Pick("w0", found.getFirst().candidates().getFirst().id())), false, true))).code);
                }
                var prepared = new java.util.ArrayList<CurriculumPdfImports.Background>();
                if (start == 120) prepared.addAll(service.backgrounds("teacher", "demo", first.id(),
                    new CurriculumPdfImports.BackgroundRequest(refs.subList(0, 20), ObjectImage.PaperStrength.AUTO)));
                assertTrue(prepared.stream().allMatch(item -> item.version() != null), prepared.toString());
                var picks = refs.stream().map(ref -> new CurriculumPdfImports.Pick(ref.vocabulary(), ref.candidate(), prepared.stream()
                    .filter(item -> item.ref().equals(ref)).findFirst().map(CurriculumPdfImports.Background::version).orElse(null))).toList();
                var saved = service.commit("teacher", "demo", first.id(), new CurriculumPdfImports.Confirm(revision, false, picks, false, more));
                assertEquals(60, saved.updated());
                revision = saved.book().revision();
            }
            assertEquals("PDF_SESSION", assertThrows(RoomError.class, () -> service.cover("teacher", "demo", first.id())).code);

            var second = service.reanalyze("teacher", "demo", first.id(), new CurriculumPdfImports.Scope(null, null, null, false));
            assertFalse(second.limited());
            assertEquals(kept.stream().map(match -> match.term().code()).toList(), second.matches().stream()
                .filter(match -> !match.candidates().isEmpty()).map(match -> match.term().code()).toList());
            var last = service.commit("teacher", "demo", second.id(), new CurriculumPdfImports.Confirm(second.revision(), false,
                second.matches().stream().filter(match -> !match.candidates().isEmpty())
                    .map(match -> new CurriculumPdfImports.Pick(match.term().code(), match.candidates().getFirst().id())).toList()));
            assertTrue(last.book().rows("Vocabulary").stream().noneMatch(word -> word.get("image_key").isEmpty()));
            assertEquals(words, last.book().rows("Vocabulary").size());
        }
    }

    private static byte[] gridPdf(int words) throws Exception {
        try (var document = new PDDocument(); var data = new ByteArrayOutputStream()) {
            for (int start = 0; start < words; start += 20) {
                var page = new PDPage(PDRectangle.LETTER);
                document.addPage(page);
                try (var content = new PDPageContentStream(document, page)) {
                    for (int i = start; i < Math.min(words, start + 20); i++) {
                        float x = (float) (612 * (.08 + .22 * (i % 4))), y = (float) (792 * (1 - .05 - .18 * (i % 20 / 4) - .13));
                        content.setNonStrokingColor(new Color(40 + i % 200, (i * 37) % 200, (i * 91) % 200));
                        content.addRect(x, y, 80, 80);
                        content.fill();
                    }
                }
            }
            document.save(data);
            return data.toByteArray();
        }
    }

    private CurriculumPdfImports setup(LessonImages images) {
        return setup(images, new DataMaintenance(root.toString()));
    }

    private CurriculumPdfImports setup(LessonImages images, DataMaintenance maintenance) {
        var store = store(images);
        var original = new ByteArrayOutputStream();
        try {
            ImageIO.write(new BufferedImage(24, 24, BufferedImage.TYPE_INT_RGB), "png", original);
        } catch (IOException failure) {
            throw new AssertionError(failure);
        }
        String oldId = images.storePdfImage(original.toByteArray()).id().toString();
        store.save(new Curriculum.Book(0, row(Map.of("curriculum_code", "demo", "title", "Example")), Map.of(
            "Units", List.of(row(Map.of("unit_code", "unit1", "unit_number", "1", "title", "Toys", "unit_type", "STANDARD", "sort_order", "1")),
                row(Map.of("unit_code", "unit2", "unit_number", "2", "title", "School", "unit_type", "STANDARD", "sort_order", "2"))),
            "Lessons", List.of(row(Map.of("lesson_code", "one", "unit_code", "unit1", "title", "Words", "lesson_type", "WORDS", "sort_order", "1")),
                row(Map.of("lesson_code", "two", "unit_code", "unit2", "title", "Words", "lesson_type", "WORDS", "sort_order", "1"))),
            "Vocabulary", List.of(row(Map.of("vocabulary_code", "toy-one", "word", "toy car", "meaning", "Giữ nguyên"), "one"),
                row(Map.of("vocabulary_code", "toy-two", "word", "toy car"), "two"),
                row(Map.of("vocabulary_code", "car", "word", "car"), "one"),
                row(Map.of("vocabulary_code", "old", "word", "carpet", "image_key", oldId), "one")))));
        return new CurriculumPdfImports(store, clock, maintenance);
    }

    @Test
    void rejectsPdfPreviewFromAnOlderGenerationEvenWithTheSameRevision() throws Exception {
        var maintenance = new DataMaintenance(root.toString());
        var images = new LessonImages(root.toString());
        try (var service = setup(images, maintenance)) {
            var preview = preview(service, "unit1", 3, 3);
            var write = maintenance.lock.writeLock();
            write.lock();
            try { maintenance.rotateGeneration(); }
            finally { write.unlock(); }
            var error = assertThrows(RoomError.class, () -> service.commit("teacher", "demo", preview.id(),
                new CurriculumPdfImports.Confirm(preview.revision(), false, List.of())));
            assertEquals("STORAGE_GENERATION_CONFLICT", error.code);
            assertEquals(preview.revision(), store(images).get("demo").revision());
        }
    }

    private static Curriculum.Row row(Map<String, String> values, String... lessons) {
        return new Curriculum.Row(values, List.of(lessons));
    }

    private CurriculumStore store(LessonImages images) {
        return new CurriculumStore(root.toString(), json, images, new LessonStore(root.toString(), json, clock));
    }

    private CurriculumPdfImports.Preview preview(CurriculumPdfImports service, String unit, Integer first, Integer last) throws Exception {
        return service.analyze("teacher", "demo", unit, first, last, false, new ByteArrayInputStream(pdf()));
    }

    private CurriculumPdfImports.Preview previewAfterCancel(CurriculumPdfImports service, CurriculumPdfImports.Preview old,
                                                               String unit, Integer first, Integer last) throws Exception {
        service.cancel("teacher", "demo", old.id());
        return preview(service, unit, first, last);
    }

    private static CurriculumPdf.Match match(CurriculumPdfImports.Preview preview, String code) {
        return preview.matches().stream().filter(item -> item.term().code().equals(code)).findFirst().orElseThrow();
    }

    private static byte[] pdf() throws Exception { return pdf(false); }

    private static byte[] pdf(boolean encrypted) throws Exception { return pdf(encrypted, false); }

    private static byte[] pdf(boolean encrypted, boolean invalidCover) throws Exception {
        try (var document = new PDDocument(); var data = new ByteArrayOutputStream()) {
            var illustration = new BufferedImage(60, 45, BufferedImage.TYPE_INT_ARGB);
            var paint = illustration.createGraphics();
            paint.setColor(Color.ORANGE);
            paint.fillRect(5, 5, 50, 35);
            paint.dispose();
            PDImageXObject icon = LosslessFactory.createFromImage(document, illustration);
            for (int number = 1; number <= 3; number++) {
                var page = new PDPage(invalidCover && number == 1 ? new PDRectangle(4000, 4000) : PDRectangle.LETTER);
                document.addPage(page);
                if (number == 2) {
                    page.setCropBox(new PDRectangle(32, 28, 470, 650));
                    page.setRotation(90);
                }
                try (var content = new PDPageContentStream(document, page)) {
                    if (number < 3) {
                        text(content, 60, number == 2 ? 650 : 745, number == 2 ? "Unit 2 School" : "Unit 1 Toys");
                        content.drawImage(icon, 100, 405, 100, 76);
                        text(content, 129, 391, "toy car!");
                        text(content, 315, 392, "bikes carpet");
                        if (number == 1) content.drawImage(icon, 110, 315, 80, 50);
                        content.drawImage(icon, 550, 725, 12, 12);
                    } else {
                        content.drawImage(icon, 0, 0, 610, 790);
                    }
                }
            }
            if (encrypted) document.protect(new org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy(
                "owner-password", "user-password", new org.apache.pdfbox.pdmodel.encryption.AccessPermission()));
            document.save(data);
            return data.toByteArray();
        }
    }

    private static void text(PDPageContentStream content, int x, int y, String value) throws Exception {
        content.beginText();
        content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 14);
        content.newLineAtOffset(x, y);
        content.showText(value);
        content.endText();
    }

    private static final class MutableClock extends Clock {
        Instant now = Instant.parse("2026-01-01T00:00:00Z");
        @Override public ZoneId getZone() { return ZoneId.of("UTC"); }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }
}
