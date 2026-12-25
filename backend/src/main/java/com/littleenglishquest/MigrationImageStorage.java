package com.littleenglishquest;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

interface MigrationImageStorage extends AutoCloseable {
    String MIME = "image/png";

    record Key(UUID teacher, UUID asset) {
        public Key { Objects.requireNonNull(asset); }

        static Key image(MigrationRepositories.Owner owner, UUID asset) { return new Key(owner.id(), asset); }
        static Key logo(UUID asset) { return new Key(null, asset); }

        String path() {
            return teacher == null ? "system/logos/" + asset + ".png" : "teachers/" + teacher + "/images/" + asset + ".png";
        }
    }

    record Metadata(String sha256, long bytes, int width, int height) {}

    void upload(Key key, Path verifiedPng, Metadata expected) throws IOException;
    InputStream open(Key key) throws IOException;
    Optional<Metadata> metadata(Key key) throws IOException;
    default boolean exists(Key key) throws IOException { return metadata(key).isPresent(); }
    void delete(Key key, Metadata expected) throws IOException;
    Optional<URI> temporaryUrl(Key key, Duration lifetime) throws IOException;
    @Override default void close() {}

    static Metadata png(InputStream input, long maxBytes) throws IOException {
        var header = input.readNBytes(24);
        if (header.length != 24 || maxBytes < 24) throw new IOException("Invalid PNG");
        ByteBuffer png = ByteBuffer.wrap(header);
        if (png.getLong() != 0x89504e470d0a1a0aL || png.getInt() != 13 || png.getInt() != 0x49484452) throw new IOException("Invalid PNG");
        int width = png.getInt(), height = png.getInt();
        if (width < 1 || height < 1 || (long) width * height > 16_000_000) throw new IOException("Invalid PNG dimensions");
        var digest = sha256();
        digest.update(header);
        byte[] buffer = new byte[64 * 1024];
        long size = header.length;
        for (int count; (count = input.read(buffer)) != -1;) {
            size += count;
            if (size > maxBytes) throw new IOException("Image exceeds storage limit");
            digest.update(buffer, 0, count);
        }
        return new Metadata(HexFormat.of().formatHex(digest.digest()), size, width, height);
    }

    static MessageDigest sha256() {
        try { return MessageDigest.getInstance("SHA-256"); }
        catch (NoSuchAlgorithmException impossible) { throw new IllegalStateException(impossible); }
    }

    static void verify(Metadata expected, Optional<Metadata> actual) throws IOException {
        if (actual.filter(expected::equals).isEmpty()) throw new IOException("Immutable image does not match its manifest");
    }

    static InputStream bounded(InputStream input, long maxBytes) {
        return new FilterInputStream(input) {
            private long remaining = maxBytes;
            @Override public int read() throws IOException {
                int value = in.read();
                if (value >= 0 && remaining-- <= 0) throw new IOException("Object exceeds storage limit");
                return value;
            }
            @Override public int read(byte[] bytes, int offset, int size) throws IOException {
                int count = in.read(bytes, offset, (int) Math.min(size, remaining + 1));
                if (count > remaining) throw new IOException("Object exceeds storage limit");
                if (count > 0) remaining -= count;
                return count;
            }
        };
    }

    final class Local implements MigrationImageStorage {
        private final Path root;
        private final long maxBytes;

        Local(Path root, long maxBytes) {
            this.root = root.toAbsolutePath().normalize();
            this.maxBytes = maxBytes;
        }

        @Override public void upload(Key key, Path source, Metadata expected) throws IOException {
            verify(expected, Optional.of(readPng(source)));
            Path target = path(key, true);
            if (!Files.exists(target, NOFOLLOW_LINKS)) {
                Path stage = Files.createTempFile(target.getParent(), ".upload-", ".tmp");
                try {
                    try (var input = bounded(Files.newInputStream(source, NOFOLLOW_LINKS), maxBytes);
                         var output = Files.newOutputStream(stage)) {
                        input.transferTo(output);
                    }
                    verify(expected, Optional.of(readPng(stage)));
                    // A hard link publishes a complete file atomically and fails if the key already exists.
                    try { Files.createLink(target, stage); }
                    catch (FileAlreadyExistsException duplicate) { /* Verify the existing immutable object below. */ }
                } finally {
                    Files.deleteIfExists(stage);
                }
            }
            verify(expected, metadata(key));
        }

        @Override public InputStream open(Key key) throws IOException {
            return bounded(Files.newInputStream(path(key, false), NOFOLLOW_LINKS), maxBytes);
        }

        @Override public Optional<Metadata> metadata(Key key) throws IOException {
            Path target = path(key, false);
            return Files.notExists(target, NOFOLLOW_LINKS) ? Optional.empty() : Optional.of(readPng(target));
        }

        @Override public void delete(Key key, Metadata expected) throws IOException {
            verify(expected, metadata(key));
            Files.delete(path(key, false));
        }

        @Override public Optional<URI> temporaryUrl(Key key, Duration lifetime) { return Optional.empty(); }

        private Metadata readPng(Path file) throws IOException {
            try (var input = Files.newInputStream(file, NOFOLLOW_LINKS)) { return png(input, maxBytes); }
        }

        private Path path(Key key, boolean create) throws IOException {
            if (create) Files.createDirectories(root);
            Path directory = root;
            Path relative = Path.of(key.path());
            for (Path part : relative.getParent()) {
                requireDirectory(directory);
                directory = directory.resolve(part);
                if (create) {
                    try { Files.createDirectory(directory); }
                    catch (FileAlreadyExistsException exists) { requireDirectory(directory); }
                }
            }
            requireDirectory(directory);
            return directory.resolve(relative.getFileName());
        }

        private static void requireDirectory(Path path) throws IOException {
            if (!Files.notExists(path, NOFOLLOW_LINKS) && !Files.isDirectory(path, NOFOLLOW_LINKS))
                throw new IOException("Invalid object directory");
        }
    }
}
