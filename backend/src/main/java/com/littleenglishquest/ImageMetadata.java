package com.littleenglishquest;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import javax.imageio.ImageIO;
import javax.imageio.stream.FileImageInputStream;

/** Reads stored PNG dimensions without decoding the raster or changing any files. */
record ImageMetadata(Status status, Integer width, Integer height, Long bytes) {
    enum Status { AVAILABLE, MISSING, UNREADABLE }

    static ImageMetadata inspect(Path path) {
        if (Files.notExists(path, LinkOption.NOFOLLOW_LINKS)) return new ImageMetadata(Status.MISSING, null, null, null);
        if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) return new ImageMetadata(Status.UNREADABLE, null, null, null);
        Long bytes = null;
        try {
            bytes = Files.size(path);
            try (var input = new FileImageInputStream(path.toFile())) {
                var readers = ImageIO.getImageReaders(input);
                if (readers.hasNext()) {
                    var reader = readers.next();
                    try {
                        reader.setInput(input, true, true);
                        if ("PNG".equalsIgnoreCase(reader.getFormatName())) {
                            int width = reader.getWidth(0), height = reader.getHeight(0);
                            if (width > 0 && height > 0 && (long) width * height <= 16_000_000L)
                                return new ImageMetadata(Status.AVAILABLE, width, height, bytes);
                        }
                    } finally { reader.dispose(); }
                }
            }
        } catch (IOException | RuntimeException unavailable) {
            // The file may be corrupt or have disappeared during inspection.
        }
        return new ImageMetadata(Status.UNREADABLE, null, null, bytes);
    }
}
