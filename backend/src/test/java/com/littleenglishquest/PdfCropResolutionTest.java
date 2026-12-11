package com.littleenglishquest;

import static org.junit.jupiter.api.Assertions.*;

import java.awt.Color;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import javax.imageio.ImageIO;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class PdfCropResolutionTest {
    @TempDir Path root;

    @Test
    void plansSharperBoundedRegionsWithoutChangingCoordinates() {
        var plan = PdfCropResolution.plan(600, 800, 0, .2, .3, .16, .08);
        assertNotNull(plan);
        assertEquals(120, plan.x(), 1e-6);
        assertEquals(496, plan.y(), 1e-6);
        assertEquals(96, plan.width(), 1e-6);
        assertEquals(64, plan.height(), 1e-6);
        assertEquals(8, plan.scale(), 1e-6);
        assertTrue(plan.width() * plan.scale() > 700);
        var large = PdfCropResolution.plan(3000, 3000, 0, 0, 0, 1, 1);
        assertNotNull(large);
        assertEquals(900, large.width() * large.scale(), .01);
        assertNull(PdfCropResolution.plan(600, 800, 0, 0, 0, .001, .3));
        assertNull(PdfCropResolution.plan(600, 800, 0, .7, .7, .4, .3));
        assertNull(PdfCropResolution.plan(Float.POSITIVE_INFINITY, 800, 0, 0, 0, 1, 1));
        var edge = PdfCropResolution.plan(600, 800, 0, .7, .7, .3000001, .3000001);
        assertNotNull(edge);
        assertEquals(600, edge.x() + edge.width(), 1e-6);
        assertEquals(0, edge.y(), 1e-6);
    }

    @Test
    void rendersActualPdfDetailAndKeepsPreviewLightweightAtEveryRotation() throws Exception {
        // Four quadrants within a crop box offset from the media box. The tiny square
        // distinguishes actual high-DPI rendering from upscaling a preview.
        try (var document = new PDDocument()) {
            for (int rotation : List.of(0, 90, 180, 270)) {
                var page = new PDPage(new PDRectangle(700, 900));
                page.setCropBox(new PDRectangle(50, 70, 600, 800));
                page.setRotation(rotation);
                document.addPage(page);
                try (var c = new PDPageContentStream(document, page)) {
                    fill(c, Color.RED, 50, 70, 300, 400);
                    fill(c, Color.BLUE, 350, 70, 300, 400);
                    fill(c, Color.GREEN, 50, 470, 300, 400);
                    fill(c, Color.YELLOW, 350, 470, 300, 400);
                    fill(c, Color.BLACK, 109, 750, 1, 1);
                }
            }
            Path file = root.resolve("rotations.pdf");
            document.save(file.toFile());
            var colors = List.of(Color.GREEN, Color.RED, Color.BLUE, Color.YELLOW);
            for (int page = 1; page <= 4; page++) {
                var crop = new CurriculumPdf.Crop(page, .05, .05, .15, .15);
                var preview = ImageIO.read(new ByteArrayInputStream(CurriculumPdf.render(file, page, null)));
                var oldCrop = ImageIO.read(new ByteArrayInputStream(CurriculumPdf.cropImage(preview, crop)));
                var result = ImageIO.read(new ByteArrayInputStream(CurriculumPdf.render(file, page, crop)));
                assertTrue(Math.max(preview.getWidth(), preview.getHeight()) <= 1850);
                assertTrue(Math.max(result.getWidth(), result.getHeight()) >= 750);
                assertTrue(Math.max(result.getWidth(), result.getHeight()) <= 900);
                assertTrue(result.getWidth() >= oldCrop.getWidth() * 3);
                assertEquals(colors.get(page - 1).getRGB(), result.getRGB(result.getWidth() / 2, result.getHeight() / 2));
                assertEquals(oldCrop.getRGB(oldCrop.getWidth() / 2, oldCrop.getHeight() / 2),
                        result.getRGB(result.getWidth() / 2, result.getHeight() / 2));
                // The 1pt black vector detail should be rendered at about 6.7px, not
                // simply a resized low-resolution preview. Inspect solid interior pixels.
                if (page == 1) {
                    int black = 0;
                    for (int y = 0; y < result.getHeight(); y++)
                        for (int x = 0; x < result.getWidth(); x++)
                            if (result.getRGB(x, y) == Color.BLACK.getRGB()) black++;
                    assertTrue(black >= 16, "small vector detail should contain a solid black interior");
                }
            }
        }
    }

    @Test
    void coordinateImportMatchesManualCropAndDoesNotLeakCropBoxBetweenTerms() throws Exception {
        byte[] pdf;
        try (var doc = new PDDocument(); var output = new ByteArrayOutputStream()) {
            var page = new PDPage(new PDRectangle(600, 800));
            doc.addPage(page);
            try (var c = new PDPageContentStream(doc, page)) {
                fill(c, Color.RED, 0, 400, 300, 400);
                fill(c, Color.BLUE, 300, 400, 300, 400);
            }
            doc.save(output);
            pdf = output.toByteArray();
        }
        Path file = root.resolve("coordinates.pdf");
        Files.write(file, pdf);
        var terms = List.of(term("red", ".1"), term("blue", ".6"));
        var analysis = CurriculumPdf.analyze(pdf, null, null, terms, List.of(), false);
        assertEquals(2, analysis.images().size());
        for (int i = 0; i < terms.size(); i++) {
            var match = analysis.matches().get(i);
            assertEquals(CurriculumPdf.Source.COORDINATE, match.source());
            assertEquals(CurriculumPdf.CropStatus.UNVERIFIED, match.cropStatus());
            var candidate = match.candidates().getFirst();
            byte[] automatic = analysis.images().get(candidate.id());
            assertArrayEquals(CurriculumPdf.render(file, 1, terms.get(i).hints().crop()), automatic);
            var image = ImageIO.read(new ByteArrayInputStream(automatic));
            assertTrue(Math.max(image.getWidth(), image.getHeight()) >= 750);
            assertEquals((i == 0 ? Color.RED : Color.BLUE).getRGB(),
                    image.getRGB(image.getWidth() / 2, image.getHeight() / 2));
        }
    }

    private static CurriculumPdf.Term term(String word, String x) {
        return new CurriculumPdf.Term(word, word, "", "", List.of(),
                new CurriculumPdf.Hints("1", "", "", "", "", List.of(x, ".1", ".15", ".15")));
    }

    private static void fill(PDPageContentStream content, Color color, float x, float y, float w, float h) throws Exception {
        content.setNonStrokingColor(color);
        content.addRect(x, y, w, h);
        content.fill();
    }
}
