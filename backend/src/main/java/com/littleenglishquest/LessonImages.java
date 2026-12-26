package com.littleenglishquest;

import static org.springframework.http.HttpStatus.*;

import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.file.attribute.FileTime;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.LinkedHashMap;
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
    private static final int MAX_LESSON_SIDE = 1280;
    private static final Set<String> FORMATS = Set.of("JPEG", "PNG", "WEBP");
    private final Path directory;
    private final ObjectImageCache objectImages;
    private record ImageVersion(UUID id, FileTime modified, long size) {}
    private final LinkedHashMap<ImageVersion, MysteryImage.Analysis> mysteryCache = new LinkedHashMap<>(32, .75f, true);

    LessonImages(@Value("${quest.data-dir}") String storage) {
        directory = Path.of(storage).resolve("images");
        objectImages = new ObjectImageCache(Path.of(storage).resolve("derived").resolve("object-images"), ObjectImageCache.VERSION);
    }

    Lesson.Picture upload(MultipartFile file) {
        return new Lesson.Picture(Lesson.PictureKind.UPLOAD, storeImage(file, directory, MAX_LESSON_SIDE).toString());
    }

    record Imported(UUID id, boolean created) {}

    synchronized Imported storePdfImage(byte[] png) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(png);
            var identifier = java.nio.ByteBuffer.wrap(hash);
            UUID id = new UUID(identifier.getLong(), identifier.getLong());
            Path target = imagePath(directory, id);
            if (DurableStorage.exists(target)) return new Imported(id, false);
            Files.createDirectories(directory);
            Path temporary = Files.createTempFile(directory, "image-", ".tmp");
            try {
                Files.write(temporary, png);
                DurableStorage.install(temporary, target);
            } finally {
                Files.deleteIfExists(temporary);
            }
            return new Imported(id, true);
        } catch (IOException | java.security.NoSuchAlgorithmException failure) {
            throw LessonStore.storageError();
        }
    }

    void removeUncommittedPdfImage(UUID id) throws IOException {
        DurableStorage.delete(imagePath(directory, id));
    }

    static UUID storeImage(MultipartFile file, Path directory) {
        return storeImage(file, directory, 1200);
    }

    private static UUID storeImage(MultipartFile file, Path directory, int maxSide) {
        if (file.getSize() > MAX_UPLOAD) {
            throw new RoomError(PAYLOAD_TOO_LARGE, "IMAGE_SIZE");
        }
        byte[] bytes = read(file);
        if (bytes.length > MAX_UPLOAD) throw new RoomError(PAYLOAD_TOO_LARGE, "IMAGE_SIZE");
        UUID id = HeavyWork.run("IMAGE_BUSY", () -> normalize(bytes, directory, maxSide));
        Path stored = imagePath(directory, id);
        try {
            DurableStorage.flush(stored);
            return id;
        } catch (IOException | RoomError failure) {
            try { DurableStorage.delete(stored); }
            catch (IOException | RoomError cleanup) { failure.addSuppressed(cleanup); }
            if (failure instanceof RoomError changed) throw changed;
            throw LessonStore.storageError();
        }
    }

    private static UUID normalize(byte[] bytes, Path directory, int maxSide) {
        BufferedImage decoded = decode(bytes);
        int orientation = ImageOrientation.read(bytes);
        int width = decoded.getWidth();
        int height = decoded.getHeight();
        double scale = Math.min(1, (double) maxSide / Math.max(width, height));
        int orientedWidth = orientation >= 5 ? height : width;
        int orientedHeight = orientation >= 5 ? width : height;
        int scaledWidth = Math.max(1, (int) Math.round(orientedWidth * scale));
        int scaledHeight = Math.max(1, (int) Math.round(orientedHeight * scale));
        var normalized = new BufferedImage(scaledWidth, scaledHeight, BufferedImage.TYPE_INT_ARGB);
        Graphics2D drawing = normalized.createGraphics();
        try {
            drawing.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            drawing.scale((double) scaledWidth / orientedWidth, (double) scaledHeight / orientedHeight);
            drawing.drawImage(decoded, ImageOrientation.transform(orientation, width, height), null);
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
                DurableStorage.install(temporary, imagePath(directory, id));
            } finally {
                Files.deleteIfExists(temporary);
            }
        } catch (IOException exception) {
            throw LessonStore.storageError();
        } finally {
            normalized.flush();
        }
        return id;
    }

    private static byte[] read(MultipartFile file) {
        try (var input = file.getInputStream()) {
            return input.readNBytes(MAX_UPLOAD + 1);
        } catch (IOException failure) {
            throw new RoomError(BAD_REQUEST, "IMAGE_FORMAT");
        }
    }

    private static BufferedImage decode(byte[] bytes) {
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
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

    ImageMetadata metadata(UUID id) {
        return ImageMetadata.inspect(DurableStorage.local(imagePath(directory, id)));
    }

    Path get(UUID id) {
        return requireImage(directory, id);
    }

    /** Loads images that are about to be used together. */
    void prefetch(java.util.Collection<UUID> ids) {
        DurableStorage.prefetch(ids.stream().map(id -> imagePath(directory, id)).toList());
    }

    boolean exists(UUID id) {
        return exists(directory, id);
    }

    static boolean exists(Path directory, UUID id) {
        return DurableStorage.exists(imagePath(directory, id));
    }

    ObjectImageCache.Asset objectImage(UUID id, String fingerprint) {
        return objectImages.prepare(DurableStorage.local(imagePath(directory, id)), fingerprint);
    }

    ObjectImageCache.Asset objectImage(UUID id, String fingerprint, boolean generate) {
        return objectImages.prepare(DurableStorage.local(imagePath(directory, id)), fingerprint, generate);
    }

    Path derivedObjectImage(String key) {
        return objectImages.get(key);
    }

    SmartPlacement.ImageSize objectImageSize(String key) {
        try (var input = ImageIO.createImageInputStream(derivedObjectImage(key).toFile())) {
            if (input == null) return null;
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) return null;
            var reader = readers.next();
            try {
                reader.setInput(input, true, true);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                return new SmartPlacement.ImageSize(width, height, trimPadding(width), trimPadding(height));
            } finally { reader.dispose(); }
        } catch (IOException | RoomError unavailable) {
            return null;
        }
    }

    // Smart Trim adds six percent padding on each side of the foreground.
    private static int trimPadding(int trimmed) {
        return Math.max(1, (int) Math.round(trimmed * .06 / 1.12));
    }

    MysteryImage.Analysis mysteryAnalysis(UUID id) {
        try {
            Path path = get(id);
            var attributes = Files.readAttributes(path, BasicFileAttributes.class);
            var version = new ImageVersion(id, attributes.lastModifiedTime(), attributes.size());
            synchronized (mysteryCache) {
                if (mysteryCache.containsKey(version)) return mysteryCache.get(version);
            }
            BufferedImage image = ImageIO.read(path.toFile());
            MysteryImage.Analysis analysis = null;
            if (image != null) {
                try { analysis = MysteryImage.inspect(image); }
                finally { image.flush(); }
            }
            synchronized (mysteryCache) {
                mysteryCache.put(version, analysis);
                if (mysteryCache.size() > 192) mysteryCache.pollFirstEntry();
            }
            return analysis;
        } catch (IOException | RuntimeException failure) {
            return null;
        }
    }

    void invalidateAnalysis() {
        objectImages.invalidate();
        synchronized (mysteryCache) {
            mysteryCache.clear();
        }
    }

    static Path requireImage(Path directory, UUID id) {
        Path path = DurableStorage.local(imagePath(directory, id));
        if (!Files.isRegularFile(path)) {
            throw new RoomError(NOT_FOUND, "IMAGE_NOT_FOUND");
        }
        return path;
    }

    String fingerprint(UUID id) {
        String known = DurableStorage.knownSha256(imagePath(directory, id));
        if (known != null) return known;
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

    static Path imagePath(Path directory, UUID id) {
        return directory.resolve(id + ".png");
    }
}
