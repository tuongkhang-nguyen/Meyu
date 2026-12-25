package com.littleenglishquest;

import static org.junit.jupiter.api.Assertions.*;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.file.Path;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

class LessonImagesTest {
    @TempDir Path storage;

    @Test
    void scalesAllShapesWithoutEnlargingAndPreservesTransparency() throws Exception {
        for (int[] sizes : new int[][]{{1800, 900, 1280, 640}, {900, 1800, 640, 1280}, {1400, 1400, 1280, 1280},
                {900, 450, 900, 450}, {64, 40, 64, 40}}) {
            var input = new BufferedImage(sizes[0], sizes[1], BufferedImage.TYPE_INT_ARGB);
            var output = upload(bytes(input, "PNG"), "png");
            assertEquals(sizes[2], output.getWidth());
            assertEquals(sizes[3], output.getHeight());
            assertEquals(0, output.getRGB(0, 0) >>> 24);
        }
    }

    @Test
    void rotatesJpegBeforeResizing() throws Exception {
        var raw = new BufferedImage(1600, 800, BufferedImage.TYPE_INT_RGB);
        var drawing = raw.createGraphics();
        drawing.setColor(Color.RED);
        drawing.fillRect(0, 0, 800, 800);
        drawing.setColor(Color.BLUE);
        drawing.fillRect(800, 0, 800, 800);
        drawing.dispose();
        byte[] jpeg = bytes(raw, "JPEG");
        var tiff = ByteBuffer.allocate(26).putShort((short) 0x4d4d).putShort((short) 42).putInt(8)
            .putShort((short) 1).putShort((short) 0x0112).putShort((short) 3).putInt(1).putShort((short) 6);
        var exif = ByteBuffer.allocate(jpeg.length + 36).put(jpeg, 0, 2)
            .putShort((short) 0xffe1).putShort((short) 34).putInt(0x45786966).putShort((short) 0)
            .put(tiff.array()).put(jpeg, 2, jpeg.length - 2).array();
        var image = upload(exif, "jpg");
        assertEquals(640, image.getWidth());
        assertEquals(1280, image.getHeight());
        assertTrue(new Color(image.getRGB(320, 150)).getRed() > 200);
        assertTrue(new Color(image.getRGB(320, 1100)).getBlue() > 200);
    }

    @Test
    void decodesOnePhotoAtATimeAndReportsABusyServer() throws Exception {
        var running = new java.util.concurrent.atomic.AtomicInteger();
        var most = new java.util.concurrent.atomic.AtomicInteger();
        try (var threads = java.util.concurrent.Executors.newFixedThreadPool(4)) {
            var results = new java.util.ArrayList<java.util.concurrent.Future<Integer>>();
            for (int index = 0; index < 4; index++) results.add(threads.submit(() -> HeavyWork.run("IMAGE_BUSY", () -> {
                most.accumulateAndGet(running.incrementAndGet(), Math::max);
                try { Thread.sleep(30); } catch (InterruptedException failure) { throw new AssertionError(failure); }
                return running.decrementAndGet();
            })));
            for (var result : results) assertEquals(0, result.get());
            assertEquals(1, most.get());

            var entered = new java.util.concurrent.CountDownLatch(1);
            var release = new java.util.concurrent.CountDownLatch(1);
            var holder = threads.submit(() -> HeavyWork.run("PDF_BUSY", () -> {
                entered.countDown();
                try { return release.await(5, java.util.concurrent.TimeUnit.SECONDS); }
                catch (InterruptedException failure) { throw new AssertionError(failure); }
            }));
            assertTrue(entered.await(5, java.util.concurrent.TimeUnit.SECONDS));
            var busy = assertThrows(RoomError.class, () -> HeavyWork.run("IMAGE_BUSY", 0, () -> null));
            assertEquals("IMAGE_BUSY", busy.code);
            release.countDown();
            assertTrue(holder.get());
        }
        assertThrows(RoomError.class, () -> upload(new byte[] { 1, 2, 3 }, "png"));
        assertEquals(8, upload(bytes(new BufferedImage(8, 8, BufferedImage.TYPE_INT_ARGB), "PNG"), "png").getWidth());
    }

    private BufferedImage upload(byte[] data, String extension) throws Exception {
        var images = new LessonImages(storage.toString());
        var picture = images.upload(new MockMultipartFile("image", "photo." + extension, "application/octet-stream", data));
        return ImageIO.read(images.get(UUID.fromString(picture.value())).toFile());
    }

    private static byte[] bytes(BufferedImage image, String format) throws Exception {
        var output = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(image, format, output));
        return output.toByteArray();
    }
}
