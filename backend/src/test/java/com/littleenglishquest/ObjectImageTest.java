package com.littleenglishquest;

import static com.littleenglishquest.ObjectImage.Status.*;
import static org.assertj.core.api.Assertions.*;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ObjectImageTest {
    @TempDir Path data;

    @Test
    void trimsExistingTransparencyAndPreservesEveryPixelOfAThinObject() {
        var image = fixture(120, 72, new Color(0, 0, 0, 0));
        fill(image, 20, 34, 80, 3, new Color(235, 135, 25, 176));
        var result = ObjectImage.prepare(image);
        assertThat(result.status()).isEqualTo(ORIGINAL_TRANSPARENT);
        assertThat(result.image().getWidth()).isEqualTo(90);
        assertThat(result.image().getHeight()).isEqualTo(5);
        assertThat(result.image().getRGB(5, 1)).isEqualTo(image.getRGB(20, 34));
        assertThat(result.image().getRGB(84, 3)).isEqualTo(image.getRGB(99, 36));
    }

    @Test
    void removesOnlyConnectedBackgroundAndKeepsWhiteDetailsInSquareAndPortraitImages() {
        for (int height : List.of(96, 140)) {
            for (Color background : List.of(Color.WHITE, new Color(148, 202, 190))) {
                var image = fixture(96, height, background);
                fill(image, 20, 24, 56, 32, new Color(61, 47, 139));
                fill(image, 28, 28, 40, 24, Color.WHITE);
                var result = ObjectImage.prepare(image);
                assertThat(result.status()).isEqualTo(PROCESSED);
                assertThat(result.image().getRGB(0, 0) >>> 24).isZero();
                assertThat(result.image().getRGB(12, 10)).isEqualTo(Color.WHITE.getRGB());
                assertThat(result.image().getRGB(3, 2)).isEqualTo(new Color(61, 47, 139).getRGB());
                assertThat(image.getRGB(0, 0)).isEqualTo(background.getRGB());
            }
        }
    }

    @Test
    void keepsComplexSceneryAndAmbiguousPaleForegroundOnTheOriginal() {
        var complex = fixture(96, 64, Color.WHITE);
        fill(complex, 0, 0, 48, 64, Color.BLUE);
        assertThat(ObjectImage.prepare(complex).status()).isEqualTo(FALLBACK);
        var touching = fixture(96, 64, Color.WHITE);
        fill(touching, 25, 20, 45, 28, new Color(230, 230, 230));
        fill(touching, 30, 24, 35, 20, Color.WHITE);
        fill(touching, 30, 20, 35, 4, Color.WHITE);
        assertThat(ObjectImage.prepare(touching).status()).isEqualTo(FALLBACK);
        assertThat(ObjectImage.prepare(fixture(96, 64, Color.WHITE)).status()).isEqualTo(FALLBACK);
    }

    @Test
    void handlesNeutralNoiseAndThinOutlinesWithoutErodingTheSubject() {
        var image = fixture(420, 180, Color.WHITE);
        fill(image, 0, 0, 3, 180, new Color(234, 236, 235));
        fill(image, 34, 84, 340, 2, new Color(225, 227, 228));
        fill(image, 34, 86, 340, 2, Color.BLACK);
        var result = ObjectImage.prepare(image);
        assertThat(result.status()).isEqualTo(PROCESSED);
        assertThat(result.image().getRGB(20, 1)).isEqualTo(new Color(225, 227, 228).getRGB());
        assertThat(result.image().getRGB(20, 3)).isEqualTo(Color.BLACK.getRGB());
    }

    @Test
    void keepsSmallEdgeContactButRejectsAnOutlineCroppedAcrossTheEdge() {
        var image = fixture(150, 140, Color.WHITE);
        fill(image, 22, 40, 95, 99, Color.BLUE);
        fill(image, 30, 139, 3, 1, Color.BLACK);
        var result = ObjectImage.prepare(image);
        assertThat(result.status()).isEqualTo(PROCESSED);
        assertThat(result.image().getRGB(14, 105)).isEqualTo(Color.BLACK.getRGB());
        fill(image, 30, 139, 8, 1, Color.BLACK);
        assertThat(ObjectImage.prepare(image).reason()).isEqualTo(ObjectImage.Reason.BORDER_CONTACT);
    }

    @Test
    void removesOnlyConnectedPaperAndPreservesAWhiteSubjectAndPrintedText() throws Exception {
        var ivory = new Color(249, 243, 229);
        var original = fixture(180, 110, ivory);
        fill(original, 40, 25, 65, 64, new Color(54, 47, 46));
        fill(original, 44, 29, 57, 56, Color.WHITE);
        fill(original, 119, 70, 15, 7, Color.BLACK);
        fill(original, 129, 71, 3, 3, ivory);
        var result = ObjectImage.removePaper(original, ObjectImage.PaperStrength.STANDARD);
        assertThat(result.status()).isEqualTo(PROCESSED);
        assertThat(result.image().getWidth()).isEqualTo(180);
        assertThat(result.image().getHeight()).isEqualTo(110);
        assertThat(result.image().getRGB(0, 5) >>> 24).isZero();
        assertThat(result.image().getRGB(70, 60)).isEqualTo(Color.WHITE.getRGB());
        assertThat(result.image().getRGB(121, 74)).isEqualTo(Color.BLACK.getRGB());
        assertThat(original.getRGB(0, 5)).isEqualTo(ivory.getRGB());
        var jpeg = data.resolve("paper-noise.jpg").toFile();
        var flattened = new BufferedImage(180, 110, BufferedImage.TYPE_INT_RGB);
        flattened.setRGB(0, 0, 180, 110, original.getRGB(0, 0, 180, 110, null, 0, 180), 0, 180);
        ImageIO.write(flattened, "JPEG", jpeg);
        var noisy = ObjectImage.removePaper(ImageIO.read(jpeg), ObjectImage.PaperStrength.STRONG);
        assertThat(noisy.status()).isEqualTo(PROCESSED);
        assertThat(noisy.image().getRGB(0, 30) >>> 24).isZero();
        assertThat(noisy.image().getRGB(70, 60) >>> 24).isEqualTo(255);
    }

    @Test
    void leavesAmbiguousPaleAndBusyCropsAndExistingTransparencyAlone() {
        for (String word : List.of("rabbit", "sheep", "egg", "teeth", "white shirt")) {
            var crop = fixture(124, 96, Color.WHITE);
            var drawing = crop.createGraphics();
            drawing.setColor(new Color(229, 228, 232));
            switch (word) {
                case "rabbit" -> { drawing.fillOval(19, 37, 77, 54); drawing.fillOval(36, 0, 13, 57); }
                case "sheep" -> { drawing.fillOval(0, 20, 99, 62); drawing.fillOval(93, 36, 26, 30); }
                case "egg" -> drawing.fillOval(28, 0, 54, 91);
                case "teeth" -> { drawing.fillOval(22, 15, 67, 39); drawing.fillOval(60, 42, 21, 56); }
                case "white shirt" -> { drawing.fillRect(31, 13, 63, 69); drawing.fillRect(0, 10, 123, 24); }
            }
            drawing.dispose();
            assertThat(ObjectImage.removePaper(crop, ObjectImage.PaperStrength.STANDARD).status())
                .as(word).isEqualTo(FALLBACK);
        }
        var busy = fixture(120, 100, Color.WHITE);
        fill(busy, 0, 0, 40, 100, Color.PINK);
        fill(busy, 82, 0, 28, 100, Color.BLUE);
        assertThat(ObjectImage.removePaper(busy, ObjectImage.PaperStrength.STANDARD).status()).isEqualTo(FALLBACK);
        assertThat(ObjectImage.removePaper(fixture(120, 100, Color.WHITE), ObjectImage.PaperStrength.STRONG).status()).isEqualTo(FALLBACK);
        var transparent = fixture(120, 100, new Color(0, 0, 0, 0));
        fill(transparent, 14, 22, 54, 45, new Color(213, 246, 234, 149));
        var result = ObjectImage.removePaper(transparent, ObjectImage.PaperStrength.STANDARD);
        assertThat(result.status()).isEqualTo(ORIGINAL_TRANSPARENT);
        assertThat(result.image()).isNull();
        assertThat(transparent.getRGB(30, 30) >>> 24).isEqualTo(149);
    }

    @Test
    void protectsWhiteLineArtClippedAtTheBottomAndKeepsAThinOutline() {
        var crop = fixture(110, 120, new Color(249, 246, 239));
        // A dark one-pixel contour around white areas and around the clipped sides of a shirt.
        fill(crop, 28, 17, 54, 1, Color.BLACK);
        fill(crop, 28, 17, 1, 103, Color.BLACK);
        fill(crop, 81, 17, 1, 103, Color.BLACK);
        fill(crop, 29, 18, 52, 102, Color.WHITE);
        fill(crop, 54, 17, 1, 1, Color.WHITE);
        fill(crop, 42, 38, 22, 5, Color.BLACK);
        fill(crop, 46, 39, 13, 3, Color.WHITE);
        fill(crop, 39, 71, 29, 8, Color.RED);
        fill(crop, 42, 72, 22, 3, Color.WHITE);
        var result = ObjectImage.removePaper(crop, ObjectImage.PaperStrength.CHARACTER);
        assertThat(result.status()).isEqualTo(PROCESSED);
        assertThat(result.partial()).isFalse();
        for (int[] point : new int[][]{{55, 119}, {50, 40}, {50, 73}, {54, 17}}) {
            assertThat(result.image().getRGB(point[0], point[1])).isEqualTo(Color.WHITE.getRGB());
        }
        assertThat(result.image().getRGB(28, 85)).isEqualTo(Color.BLACK.getRGB());
        assertThat(result.image().getRGB(15, 119) >>> 24).isZero();
    }

    @Test
    void flagsPartialRemovalWhenDifferentPaperTonesRemainAtTheBorder() {
        var crop = fixture(120, 100, Color.WHITE);
        fill(crop, 0, 0, 17, 100, new Color(222, 222, 222));
        fill(crop, 46, 32, 39, 33, Color.BLUE);
        var result = ObjectImage.removePaper(crop, ObjectImage.PaperStrength.AUTO);
        assertThat(result.status()).isEqualTo(PROCESSED);
        assertThat(result.partial()).isTrue();
        assertThat(result.image().getRGB(0, 0) >>> 24).isEqualTo(255);
        assertThat(result.image().getRGB(119, 0) >>> 24).isZero();
    }

    @Test
    void aFlatRectangularObjectStillUsesNormalBackgroundRemoval() {
        var picture = fixture(130, 120, Color.WHITE);
        fill(picture, 13, 12, 104, 95, Color.ORANGE);
        var result = ObjectImage.removePaper(picture, ObjectImage.PaperStrength.AUTO);
        assertThat(result.status()).isEqualTo(PROCESSED);
        assertThat(result.borderOnly()).isFalse();
        assertThat(result.image().getRGB(12, 12) >>> 24).isZero();
    }

    @Test
    void neverErasesCloudsTouchingAnIllustrationEdge() {
        for (var mode : List.of(ObjectImage.PaperStrength.AUTO, ObjectImage.PaperStrength.STRONG, ObjectImage.PaperStrength.CHARACTER)) {
            var picture = fixture(140, 100, new Color(115, 199, 235));
            fill(picture, 0, 72, 37, 16, Color.WHITE); // Cloud touching the edge of the crop.
            fill(picture, 36, 23, 13, 9, Color.WHITE);
            fill(picture, 78, 35, 29, 30, Color.ORANGE);
            fill(picture, 90, 64, 1, 32, Color.BLACK);
            var result = ObjectImage.removePaper(picture, mode);
            assertThat(result.reason()).isEqualTo(ObjectImage.Reason.ILLUSTRATION);
            assertThat(result.image()).isNull();
            assertThat(picture.getRGB(0, 80)).isEqualTo(Color.WHITE.getRGB());
            assertThat(picture.getRGB(90, 86)).isEqualTo(Color.BLACK.getRGB());
        }
    }

    @Test
    void clearsOnlyProvenPaperOutsideAnIllustration() {
        var picture = fixture(150, 120, Color.WHITE);
        fill(picture, 12, 12, 127, 97, new Color(118, 197, 234));
        fill(picture, 12, 27, 33, 12, Color.WHITE);
        fill(picture, 70, 55, 39, 25, Color.ORANGE);
        fill(picture, 88, 79, 1, 28, Color.BLACK);
        for (var mode : List.of(ObjectImage.PaperStrength.AUTO, ObjectImage.PaperStrength.BORDER_ONLY)) {
            var result = ObjectImage.removePaper(picture, mode);
            assertThat(result.borderOnly()).isTrue();
            assertThat(result.image().getRGB(0, 0) >>> 24).isZero();
            for (int y = 12; y < 109; y++) for (int x = 12; x < 139; x++) {
                assertThat(result.image().getRGB(x, y)).isEqualTo(picture.getRGB(x, y));
            }
        }
    }

    @Test
    void cachesNearWhiteJpegAcrossRestartsAndKeysByContentAndVersion() throws Exception {
        Path original = data.resolve("source.jpg");
        var jpeg = new BufferedImage(128, 96, BufferedImage.TYPE_INT_RGB);
        fill(jpeg, 0, 0, 128, 96, new Color(248, 248, 248));
        fill(jpeg, 32, 32, 64, 32, new Color(30, 70, 130));
        ImageIO.write(jpeg, "JPEG", original.toFile());
        byte[] originalBytes = Files.readAllBytes(original);
        Path storage = data.resolve("derived");
        var cache = new ObjectImageCache(storage, "v1");
        var asset = cache.prepare(original, digest(original));
        assertThat(asset.status()).isEqualTo(PROCESSED);
        Path output = cache.get(asset.key());
        var modified = Files.getLastModifiedTime(output);
        var reopened = new ObjectImageCache(storage, "v1");
        assertThat(reopened.prepare(original, digest(original))).isEqualTo(asset);
        assertThat(Files.getLastModifiedTime(output)).isEqualTo(modified);
        assertThat(Files.readAllBytes(original)).isEqualTo(originalBytes);

        Files.writeString(output, "corrupt");
        assertThat(reopened.prepare(original, digest(original))).isEqualTo(asset);
        assertThat(ImageIO.read(output.toFile()).getColorModel().hasAlpha()).isTrue();
        assertThat(new ObjectImageCache(storage, "v2").prepare(original, digest(original)).key()).isNotEqualTo(asset.key());
        fill(jpeg, 48, 32, 16, 16, Color.RED);
        ImageIO.write(jpeg, "JPEG", original.toFile());
        assertThat(cache.prepare(original, digest(original)).key()).isNotEqualTo(asset.key());
        assertThatThrownBy(() -> cache.get("../source.jpg")).isInstanceOf(RoomError.class);
    }

    @Test
    void cachesFallbackAndFailuresAndBoundsConcurrentWrites() throws Exception {
        var storage = data.resolve("derived");
        var cache = new ObjectImageCache(storage, "v1");
        Path original = data.resolve("sample.png");
        ImageIO.write(fixture(80, 60, Color.WHITE), "PNG", original.toFile());
        assertThat(cache.prepare(original, digest(original)).status()).isEqualTo(FALLBACK);
        assertThat(new ObjectImageCache(storage, "v1").prepare(original, digest(original)).status()).isEqualTo(FALLBACK);
        Path corrupt = Files.writeString(data.resolve("invalid.png"), "invalid");
        assertThat(cache.prepare(corrupt, digest(corrupt)).status()).isEqualTo(FAILED);
        Path oversized = data.resolve("too-wide.png");
        ImageIO.write(fixture(1281, 16, Color.WHITE), "PNG", oversized.toFile());
        assertThat(cache.prepare(oversized, digest(oversized)).status()).isEqualTo(FAILED);
        assertThat(new ObjectImageCache(original, "v1").prepare(oversized, digest(oversized)).status()).isEqualTo(FAILED);

        var image = fixture(240, 180, Color.WHITE);
        fill(image, 48, 52, 140, 70, Color.BLUE);
        ImageIO.write(image, "PNG", original.toFile());
        String hash = digest(original);
        var signal = new CountDownLatch(1);
        try (var workers = Executors.newVirtualThreadPerTaskExecutor()) {
            var tasks = java.util.stream.IntStream.range(0, 16).mapToObj(index -> workers.submit(() -> {
                signal.await();
                return cache.prepare(original, hash);
            })).toList();
            signal.countDown();
            for (var task : tasks) assertThat(task.get().status()).isIn(FALLBACK, PROCESSED);
        }
        assertThat(cache.prepare(original, hash).status()).isEqualTo(PROCESSED);
        try (var paths = Files.list(storage)) {
            assertThat(paths.map(path -> path.getFileName().toString()).filter(name -> name.endsWith(".png")).count()).isOne();
        }
    }

    private static BufferedImage fixture(int width, int height, Color background) {
        var image = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        fill(image, 0, 0, width, height, background);
        return image;
    }

    private static void fill(BufferedImage image, int x, int y, int width, int height, Color color) {
        var drawing = image.createGraphics();
        try {
            drawing.setColor(color);
            drawing.fillRect(x, y, width, height);
        } finally { drawing.dispose(); }
    }

    private static String digest(Path path) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(path)));
    }
}
