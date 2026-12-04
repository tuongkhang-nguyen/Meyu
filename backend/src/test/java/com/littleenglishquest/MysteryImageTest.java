package com.littleenglishquest;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class MysteryImageTest {
    @TempDir Path storage;

    @Test
    void trimsSafeBordersForPencilRulerBookAndBagWithPadding() {
        int[][] subjects = {{550, 28}, {540, 68}, {155, 390}, {310, 290}};
        for (int i = 0; i < subjects.length; i++) {
            int width = subjects[i][0];
            int height = subjects[i][1];
            var fixture = draw(800, 600, width, height, i % 2 == 0);
            var analysis = MysteryImage.inspect(fixture);
            var region = analysis.region;
            assertThat(region.width()).isGreaterThan(width).isLessThan(fixture.getWidth());
            assertThat(region.height()).isGreaterThan(height).isLessThan(fixture.getHeight());
            assertThat(region.x()).isLessThan((800 - width) / 2);
            assertThat(region.y()).isLessThan((600 - height) / 2);
            assertThat(analysis.quality.whitespace()).isTrue();
            var game = new MysteryGame(MysteryGame.Settings.resolve(new MysteryGame.Settings(true, 8, 30, true)), analysis);
            assertThat(game.order).hasSize(game.board.rows() * game.board.columns()).doesNotHaveDuplicates();
            assertThat(game.durationMs()).isEqualTo(30_000L);
            if (width > height * 2) assertThat(game.board.rows()).isLessThan(game.board.columns());
            if (height > width * 2) assertThat(game.board.columns()).isLessThan(game.board.rows());
        }
    }

    @Test
    void keepsComplexEdgesAndReportsLowPixelDimensions() {
        var complex = draw(280, 210, 240, 170, false);
        complex.setRGB(0, 0, Color.ORANGE.getRGB());
        for (int x = 0; x < 280; x++) complex.setRGB(x, 1, Color.BLUE.getRGB());
        var analysis = MysteryImage.inspect(complex);
        assertThat(analysis.region).isEqualTo(new MysteryImage.Region(280, 210, 0, 0, 280, 210));
        assertThat(analysis.quality.lowResolution()).isTrue();
        assertThat(analysis.quality.whitespace()).isFalse();
        assertThat(analysis.revealOrder(3, 3)).hasSize(9).doesNotHaveDuplicates();
    }

    @Test
    void spreadsSparseCluesThroughTheRevealOrder() {
        var fixture = new BufferedImage(600, 600, BufferedImage.TYPE_INT_RGB);
        var graphics = fixture.createGraphics();
        graphics.setColor(Color.WHITE);
        graphics.fillRect(0, 0, 600, 600);
        graphics.setColor(Color.BLUE);
        graphics.fillRect(20, 20, 60, 60);
        graphics.fillRect(520, 520, 60, 60);
        graphics.dispose();
        var order = MysteryImage.inspect(fixture).revealOrder(6, 6);
        assertThat(order).hasSize(36).doesNotHaveDuplicates();
        assertThat(java.util.List.of(order.get(9), order.get(27))).containsExactlyInAnyOrder(0, 35);
    }

    @Test
    void analysisIsCachedWithoutChangingOriginalOrInternalWhite() throws Exception {
        var images = new LessonImages(storage.toString());
        UUID id = UUID.randomUUID();
        var path = LessonImages.imagePath(Files.createDirectories(storage.resolve("images")), id);
        var fixture = draw(640, 480, 300, 300, false);
        fixture.setRGB(320, 240, Color.WHITE.getRGB());
        ImageIO.write(fixture, "PNG", path.toFile());
        byte[] original = Files.readAllBytes(path);
        var analysis = images.mysteryAnalysis(id);
        assertThat(images.mysteryAnalysis(id)).isSameAs(analysis);
        assertThat(Files.readAllBytes(path)).isEqualTo(original);
        assertThat(analysis.region.x()).isLessThan(320);
        assertThat(analysis.region.x() + analysis.region.width()).isGreaterThan(320);
    }

    private BufferedImage draw(int width, int height, int subjectWidth, int subjectHeight, boolean transparent) {
        var image = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        var graphics = image.createGraphics();
        if (!transparent) {
            graphics.setColor(Color.WHITE);
            graphics.fillRect(0, 0, width, height);
        }
        graphics.setColor(new Color(40, 100, 150));
        graphics.fillRect((width - subjectWidth) / 2, (height - subjectHeight) / 2, subjectWidth, subjectHeight);
        graphics.dispose();
        return image;
    }
}
