package com.littleenglishquest;

import static org.junit.jupiter.api.Assertions.*;
import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ImageMetadataTest {
    @TempDir Path directory;

    @Test void readsPngHeaderAndBytesWithoutChangingSource() throws Exception {
        Path file = directory.resolve("image.png");
        ImageIO.write(new BufferedImage(172, 109, BufferedImage.TYPE_INT_ARGB), "PNG", file.toFile());
        byte[] original = Files.readAllBytes(file);
        var result = ImageMetadata.inspect(file);
        assertEquals(ImageMetadata.Status.AVAILABLE, result.status());
        assertEquals(172, result.width());
        assertEquals(109, result.height());
        assertEquals((long) original.length, result.bytes());
        assertArrayEquals(original, Files.readAllBytes(file));
    }

    @Test void distinguishesMissingUnreadableAndWrongFormat() throws Exception {
        Path file = directory.resolve("image.png");
        assertEquals(ImageMetadata.Status.MISSING, ImageMetadata.inspect(file).status());
        Files.writeString(file, "not an image");
        assertEquals(ImageMetadata.Status.UNREADABLE, ImageMetadata.inspect(file).status());
        ImageIO.write(new BufferedImage(40, 60, BufferedImage.TYPE_INT_RGB), "JPEG", file.toFile());
        assertEquals(ImageMetadata.Status.UNREADABLE, ImageMetadata.inspect(file).status());
        assertEquals(ImageMetadata.Status.UNREADABLE, ImageMetadata.inspect(directory).status());
    }
}
