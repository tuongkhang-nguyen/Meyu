package com.littleenglishquest;

import static com.littleenglishquest.ObjectImage.Status.*;
import static org.springframework.http.HttpStatus.NOT_FOUND;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.file.attribute.FileTime;
import java.util.LinkedHashMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import javax.imageio.stream.FileImageOutputStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

final class ObjectImageCache {
    static final String VERSION = "v2";
    private static final Logger LOG = LoggerFactory.getLogger(ObjectImageCache.class);
    private static final Pattern KEY = Pattern.compile("v[0-9]{1,6}-[a-f0-9]{64}");
    private static final int MAX_FILE = 10 * 1024 * 1024;
    private final Path directory;
    private final String version;
    private final Semaphore capacity = new Semaphore(2);
    private final java.util.Set<String> inFlight = ConcurrentHashMap.newKeySet();
    private final LinkedHashMap<String, Long> writeFailures = new LinkedHashMap<>();
    private final LinkedHashMap<Path, Stamp> validated = new LinkedHashMap<>(32, .75f, true);

    private record Stamp(long size, FileTime modified) {}
    record Asset(ObjectImage.Status status, String key) {}

    ObjectImageCache(Path directory, String version) {
        this.directory = directory;
        this.version = version;
    }

    void invalidate() {
        synchronized (validated) { validated.clear(); }
        synchronized (writeFailures) { writeFailures.clear(); }
    }

    Asset prepare(Path original, String fingerprint) {
        return prepare(original, fingerprint, true);
    }

    Asset prepare(Path original, String fingerprint, boolean generate) {
        String key = version + "-" + fingerprint;
        if (!KEY.matcher(key).matches()) return new Asset(FAILED, null);
        var cached = cached(key, false);
        if (cached != null) return cached;
        if (!generate) return new Asset(FALLBACK, null);
        synchronized (writeFailures) {
            if (writeFailures.getOrDefault(key, 0L) > System.currentTimeMillis()) return new Asset(FAILED, null);
        }
        if (!capacity.tryAcquire()) return new Asset(FALLBACK, null);
        if (!inFlight.add(key)) {
            capacity.release();
            return new Asset(FALLBACK, null);
        }
        try {
            cached = cached(key, true);
            if (cached != null) return cached;
            var source = read(original, 1280);
            ObjectImage.Result result;
            try { result = ObjectImage.prepare(source); }
            finally { source.flush(); }
            if (result.image() == null) {
                LOG.debug("Playground image kept its background ({})", result.reason());
                write(path(key, result.status()), null);
                return new Asset(result.status(), null);
            }
            Path destination = path(key, result.status());
            try { write(destination, result.image()); }
            finally { result.image().flush(); }
            remember(destination);
            return new Asset(result.status(), key);
        } catch (IOException | RuntimeException failure) {
            LOG.debug("Could not prepare a Playground image ({})", failure.getClass().getSimpleName());
            try {
                write(path(key, FAILED), null);
            } catch (IOException | RuntimeException unavailable) {
                synchronized (writeFailures) {
                    writeFailures.put(key, System.currentTimeMillis() + 30_000);
                    if (writeFailures.size() > 192) writeFailures.pollFirstEntry();
                }
            }
            return new Asset(FAILED, null);
        } finally {
            inFlight.remove(key);
            capacity.release();
        }
    }

    Path get(String key) {
        if (KEY.matcher(key).matches()) {
            for (var status : new ObjectImage.Status[] { ORIGINAL_TRANSPARENT, PROCESSED }) {
                Path path = path(key, status);
                if (Files.isRegularFile(path)) return path;
            }
        }
        throw new RoomError(NOT_FOUND, "IMAGE_NOT_FOUND");
    }

    private Asset cached(String key, boolean verify) {
        for (var status : new ObjectImage.Status[] { ORIGINAL_TRANSPARENT, PROCESSED }) {
            Path path = path(key, status);
            if (valid(path, verify)) return new Asset(status, key);
        }
        if (Files.isRegularFile(path(key, FALLBACK))) return new Asset(FALLBACK, null);
        if (Files.isRegularFile(path(key, FAILED))) return new Asset(FAILED, null);
        return null;
    }

    private boolean valid(Path path, boolean verify) {
        try {
            if (!Files.isRegularFile(path)) return false;
            Stamp stamp = stamp(path);
            synchronized (validated) {
                if (stamp.equals(validated.get(path))) return true;
            }
            if (!verify) return false;
            var image = read(path, 1440);
            try {
                if (!image.getColorModel().hasAlpha()) return false;
                remember(path);
                return true;
            } finally { image.flush(); }
        } catch (IOException | RuntimeException corrupt) {
            return false;
        }
    }

    private void remember(Path path) throws IOException {
        Stamp stamp = stamp(path);
        synchronized (validated) {
            validated.put(path, stamp);
            if (validated.size() > 192) validated.pollFirstEntry();
        }
    }

    private static Stamp stamp(Path path) throws IOException {
        var attrs = Files.readAttributes(path, BasicFileAttributes.class);
        return new Stamp(attrs.size(), attrs.lastModifiedTime());
    }

    private static BufferedImage read(Path path, int maxSide) throws IOException {
        if (Files.size(path) > MAX_FILE) throw new IOException("Image exceeds byte limit");
        try (var input = ImageIO.createImageInputStream(path.toFile())) {
            if (input == null) throw new IOException("Missing image stream");
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw new IOException("Invalid image");
            var reader = readers.next();
            try {
                String format = reader.getFormatName();
                if (!format.equalsIgnoreCase("PNG") && !format.equalsIgnoreCase("JPEG") && !format.equalsIgnoreCase("WEBP")) {
                    throw new IOException("Unsupported image format");
                }
                reader.setInput(input, true, true);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                if (width < 1 || height < 1 || width > maxSide || height > maxSide) {
                    throw new IOException("Image exceeds pixel limit");
                }
                return reader.read(0);
            } finally { reader.dispose(); }
        }
    }

    private Path path(String key, ObjectImage.Status status) {
        return directory.resolve(key + switch (status) {
            case ORIGINAL_TRANSPARENT -> ".alpha.png";
            case PROCESSED -> ".cut.png";
            case FALLBACK -> ".fallback";
            case FAILED -> ".failed";
        });
    }

    private void write(Path destination, BufferedImage image) throws IOException {
        Files.createDirectories(directory);
        Path temporary = Files.createTempFile(directory, "object-", ".tmp");
        try {
            if (image != null) {
                try (var output = new FileImageOutputStream(temporary.toFile())) {
                    if (!ImageIO.write(image, "PNG", output)) throw new IOException("Missing PNG encoder");
                }
            }
            try {
                Files.move(temporary, destination, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException ex) {
                Files.move(temporary, destination, StandardCopyOption.REPLACE_EXISTING);
            }
        } finally { Files.deleteIfExists(temporary); }
    }
}
