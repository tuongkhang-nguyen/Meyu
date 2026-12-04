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
