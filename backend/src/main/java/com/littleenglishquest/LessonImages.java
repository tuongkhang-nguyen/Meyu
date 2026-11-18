package com.littleenglishquest;

import static org.springframework.http.HttpStatus.*;

import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import javax.imageio.ImageIO;
import javax.imageio.stream.FileImageOutputStream;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
class LessonImages {
    private static final int MAX_UPLOAD = 5 * 1024 * 1024;
    private static final long MAX_PIXELS = 16_000_000;
    private static final int MAX_SIDE = 1200;
    private static final Set<String> FORMATS = Set.of("JPEG", "PNG", "WEBP");
    private final Path directory;

    LessonImages(@Value("${quest.data-dir}") String storage) {
        directory = Path.of(storage).resolve("images");
    }

    Lesson.Picture upload(MultipartFile file) {
        if (file.getSize() > MAX_UPLOAD) {
            throw new RoomError(PAYLOAD_TOO_LARGE, "IMAGE_SIZE");
        }
        BufferedImage decoded = decode(file);
        int width = decoded.getWidth();
        int height = decoded.getHeight();
        double scale = Math.min(1, (double) MAX_SIDE / Math.max(width, height));
        int scaledWidth = Math.max(1, (int) Math.round(width * scale));
        int scaledHeight = Math.max(1, (int) Math.round(height * scale));
        var normalized = new BufferedImage(scaledWidth, scaledHeight, BufferedImage.TYPE_INT_ARGB);
        Graphics2D drawing = normalized.createGraphics();
        try {
            drawing.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            drawing.drawImage(decoded, 0, 0, scaledWidth, scaledHeight, null);
        } finally {
            drawing.dispose();
            decoded.flush();
        }

        UUID id = UUID.randomUUID();
        try {
            Files.createDirectories(directory);
            Path temporary = Files.createTempFile(directory, "image-", ".tmp");
            try {
                try (var output = new FileImageOutputStream(temporary.toFile())) {
                    if (!ImageIO.write(normalized, "PNG", output)) {
                        throw LessonStore.storageError();
                    }
                }
                Files.move(temporary, imagePath(id), StandardCopyOption.ATOMIC_MOVE);
            } finally {
                Files.deleteIfExists(temporary);
            }
        } catch (IOException exception) {
            throw LessonStore.storageError();
        } finally {
            normalized.flush();
        }
        return new Lesson.Picture(Lesson.PictureKind.UPLOAD, id.toString());
    }

    private static BufferedImage decode(MultipartFile file) {
        try (var original = file.getInputStream(); var input = new MemoryCacheImageInputStream(original)) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw new RoomError(BAD_REQUEST, "IMAGE_FORMAT");
            }
            var reader = readers.next();
            try {
                if (!FORMATS.contains(reader.getFormatName().toUpperCase(Locale.ROOT))) {
                    throw new RoomError(BAD_REQUEST, "IMAGE_FORMAT");
                }
                reader.setInput(input, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width < 1 || height < 1 || (long) width * height > MAX_PIXELS) {
                    throw new RoomError(BAD_REQUEST, "IMAGE_DIMENSIONS");
                }
                return reader.read(0);
            } finally {
                reader.dispose();
            }
        } catch (RoomError error) {
            throw error;
        } catch (IOException | RuntimeException exception) {
            throw new RoomError(BAD_REQUEST, "IMAGE_FORMAT");
        }
    }

    Path get(UUID id) {
        Path path = imagePath(id);
        if (!Files.isRegularFile(path)) {
            throw new RoomError(NOT_FOUND, "IMAGE_NOT_FOUND");
        }
        return path;
    }

    String fingerprint(UUID id) {
        try (var input = Files.newInputStream(get(id))) {
            var digest = MessageDigest.getInstance("SHA-256");
            byte[] bytes = new byte[8192];
            int size;
            while ((size = input.read(bytes)) != -1) {
                digest.update(bytes, 0, size);
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (IOException | java.security.NoSuchAlgorithmException exception) {
            throw LessonStore.storageError();
        }
    }

    private Path imagePath(UUID id) {
        return directory.resolve(id + ".png");
    }
}
