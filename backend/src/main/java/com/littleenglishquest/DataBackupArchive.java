package com.littleenglishquest;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;
import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.PAYLOAD_TOO_LARGE;

import com.fasterxml.jackson.annotation.JsonFormat;
import java.io.DataInputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestOutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import java.util.zip.CheckedInputStream;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

final class DataBackupArchive {
    static final List<String> ROOTS = List.of("curricula", "lessons", "images", "website-logos", "pupils",
        "curriculum-images.json", "website-settings.json");
    private static final String MANIFEST = "manifest.json";
    private static final String APPLICATION = "Meyu";
    private static final int VERSION = 1;
    private static final int BUFFER_SIZE = 64 * 1024;
    private static final int MAX_MANIFEST = 8 * 1024 * 1024;
    private static final int MAX_DOCUMENT = 16 * 1024 * 1024;
    private static final int MAX_IMAGE = 64 * 1024 * 1024;
    private static final String ID = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}";
    private static final Pattern VALID_PATH = Pattern.compile(
        "curricula/book-[a-z0-9][a-z0-9_-]{0,79}\\.json|(?:lessons|pupils)/" + ID + "\\.json|(?:images|website-logos)/" + ID + "\\.png");

    record Counts(long curriculumCount, long lessonCount, long vocabularyCount, long imageCount, long totalUncompressedBytes) {}
    record Entry(String path, long size, String sha256) {}
    record Manifest(int formatVersion, String applicationName, String applicationVersion, @JsonFormat(shape = JsonFormat.Shape.STRING) Instant createdAt,
                    long curriculumCount, long lessonCount, long vocabularyCount, long imageCount, int fileCount,
                    long totalUncompressedBytes, List<Entry> files) {
        Counts counts() {
            return new Counts(curriculumCount, lessonCount, vocabularyCount, imageCount, totalUncompressedBytes);
        }
    }

    private final JsonMapper json;
    private final long maxCompressed;
    private final long maxBytes;
    private final int maxEntries;

    DataBackupArchive(JsonMapper json, long maxCompressed, long maxBytes, int maxEntries) {
        this.json = json.rebuild().enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).build();
        this.maxCompressed = maxCompressed;
        this.maxBytes = maxBytes;
        this.maxEntries = maxEntries;
    }

    List<String> inventory(Path root, Runnable check) throws IOException {
        var result = new ArrayList<String>();
        for (String name : ROOTS) {
            check.run();
            Path path = root.resolve(name);
            if (Files.notExists(path, NOFOLLOW_LINKS)) continue;
            if (name.endsWith(".json")) {
                add(result, root, path, check);
            } else {
                if (!Files.isDirectory(path, NOFOLLOW_LINKS)) throw invalid();
                try (var paths = Files.list(path)) {
                    for (var candidate : (Iterable<Path>) paths::iterator) {
                        add(result, root, candidate, check);
                    }
                }
            }
        }
        return result.stream().sorted().toList();
    }

    private void add(List<String> entries, Path root, Path path, Runnable check) {
        check.run();
        String relative = root.relativize(path).toString().replace(path.getFileSystem().getSeparator(), "/");
        if (!allowed(relative)) return;
        if (!Files.isRegularFile(path, NOFOLLOW_LINKS)) throw invalid();
        if (entries.size() == maxEntries) throw tooLarge();
        entries.add(relative);
    }

    Manifest write(Path root, Path destination, String appVersion, Instant now, Runnable check) throws IOException {
        return write(root, destination, appVersion, now, check, null, null);
    }

    Manifest write(Path root, Path destination, String appVersion, Instant now, Runnable check,
                   MessageDigest sha256, MessageDigest md5) throws IOException {
        var paths = inventory(root, check);
        var counts = inspect(root, paths, true, check);
        DataBackupService.requireSpace(destination.getParent(), Math.min(maxCompressed,
            counts.totalUncompressedBytes() + MAX_MANIFEST + paths.size() * 512L));
        var entries = new ArrayList<Entry>();
        byte[] buffer = new byte[BUFFER_SIZE];
        try (var file = Files.newOutputStream(destination);
             var buffered = new java.io.BufferedOutputStream(file, BUFFER_SIZE);
             var zip = new ZipOutputStream(new LimitedOutput(sha256 == null ? buffered
                 : new DigestOutputStream(new DigestOutputStream(buffered, sha256), md5), maxCompressed))) {
            for (String path : paths) {
                zip.setLevel(path.endsWith(".png") ? 0 : 1);
                zip.putNextEntry(new ZipEntry("data/" + path));
                try (var source = Files.newInputStream(root.resolve(path), NOFOLLOW_LINKS)) {
                    entries.add(copy(path, source, zip, cap(path), buffer, check));
                }
                zip.closeEntry();
            }
            var manifest = new Manifest(VERSION, APPLICATION, appVersion, now, counts.curriculumCount(),
                counts.lessonCount(), counts.vocabularyCount(), counts.imageCount(), entries.size(),
                counts.totalUncompressedBytes(), List.copyOf(entries));
            zip.setLevel(1);
            zip.putNextEntry(new ZipEntry(MANIFEST));
            byte[] metadata = json.writeValueAsBytes(manifest);
            if (metadata.length > MAX_MANIFEST) throw tooLarge();
            zip.write(metadata);
            zip.closeEntry();
            return manifest;
        }
    }

    Manifest extract(Path upload, Path stage, Runnable check) throws IOException {
        validateCentralDirectory(upload, check);
        try (ZipFile zip = new ZipFile(upload.toFile())) {
            if (zip.size() > maxEntries + 1) throw tooLarge();
            var archiveEntries = new HashMap<String, ZipEntry>();
            for (var entry : zip.stream().toList()) {
                check.run();
                String name = entry.getName();
                if (entry.isDirectory() || !MANIFEST.equals(name) && (!name.startsWith("data/") || !allowed(name.substring(5)))
                    || archiveEntries.putIfAbsent(name, entry) != null) throw invalid();
            }
            var header = archiveEntries.remove(MANIFEST);
            if (header == null) throw invalid();
            if (header.getSize() > MAX_MANIFEST) throw tooLarge();
            Manifest manifest;
            try (var input = new CheckedInputStream(zip.getInputStream(header), new CRC32())) {
                byte[] bytes = input.readNBytes(MAX_MANIFEST + 1);
                if (bytes.length > MAX_MANIFEST) throw tooLarge();
                if (input.getChecksum().getValue() != header.getCrc()) throw invalid();
                manifest = json.readValue(bytes, Manifest.class);
            }
            if (manifest == null || !APPLICATION.equals(manifest.applicationName()) || manifest.formatVersion() != VERSION)
                throw new RoomError(BAD_REQUEST, "BACKUP_VERSION");
            if (manifest.applicationVersion() == null || !manifest.applicationVersion().matches("[A-Za-z0-9._+\\-]{1,80}")
                || manifest.createdAt() == null || manifest.files() == null || manifest.fileCount() != archiveEntries.size()
                || manifest.files().size() != archiveEntries.size() || manifest.totalUncompressedBytes() < 0) throw invalid();
            if (manifest.totalUncompressedBytes() > maxBytes) throw tooLarge();
            DataBackupService.requireSpace(stage, manifest.totalUncompressedBytes());
            var paths = new ArrayList<String>();
            var buffer = new byte[BUFFER_SIZE];
            long remaining = manifest.totalUncompressedBytes();
            for (Entry file : manifest.files()) {
                check.run();
                if (file == null || !allowed(file.path()) || file.size() < 0 || file.sha256() == null
                    || !file.sha256().matches("[0-9a-f]{64}")) throw invalid();
                var entry = archiveEntries.remove("data/" + file.path());
                if (entry == null || entry.getSize() != file.size() || file.size() > remaining) throw invalid();
                if (file.size() > cap(file.path())) throw tooLarge();
                Path output = stage.resolve(file.path());
                Files.createDirectories(output.getParent());
                try (var input = new CheckedInputStream(zip.getInputStream(entry), new CRC32()); var out = Files.newOutputStream(output)) {
                    if (!copy(file.path(), input, out, file.size(), buffer, check).equals(file) || input.getChecksum().getValue() != entry.getCrc())
                        throw new RoomError(BAD_REQUEST, "BACKUP_CHECKSUM");
                }
                paths.add(file.path());
                remaining -= file.size();
            }
            if (remaining != 0 || !archiveEntries.isEmpty() || !inspect(stage, paths, true, check).equals(manifest.counts())) throw invalid();
            return manifest;
        } catch (tools.jackson.core.JacksonException | IllegalArgumentException | java.util.zip.ZipException invalid) {
            throw invalid();
        }
    }

    Counts inspect(Path root, List<String> paths, boolean validate, Runnable check) throws IOException {
        long bytes = 0;
        long books = 0;
        long lessons = 0;
        long words = 0;
        long images = 0;
        var files = new HashSet<>(paths);
        Predicate<UUID> hasImage = id -> id != null && files.contains("images/" + id + ".png");
        Map<String, UUID> imageKeys = Map.of();
        if (files.contains("curriculum-images.json")) {
            var assets = read(root.resolve("curriculum-images.json"), CurriculumStore.Assets.class);
            if (assets == null || assets.items() == null) throw invalid();
            try {
                imageKeys = ImageReferences.index(assets.items(), id -> {
                    check.run();
                    return !validate || hasImage.test(id);
                });
            } catch (Curriculum.Invalid failure) { throw invalid(); }
        }
        for (String path : paths) {
            check.run();
            Path file = root.resolve(path);
            long size = Files.size(file);
            if (size > cap(path) || size > maxBytes - bytes) throw tooLarge();
            bytes += size;
            if (path.startsWith("curricula/")) {
                var book = read(file, Curriculum.Book.class);
                if (book == null || book.info() == null || book.info().fields() == null || book.tables() == null
                    || book.code() == null || book.tables().containsValue(null)
                    || book.revision() < 0 || !path.equals("curricula/book-" + book.code().toLowerCase(Locale.ROOT) + ".json")) throw invalid();
                if (validate) {
                    if (!Curriculum.SCHEMA.subList(1, Curriculum.SCHEMA.size()).stream().map(Curriculum.Sheet::name)
                        .toList().containsAll(book.tables().keySet())) throw invalid();
                    Curriculum.Book normalized;
                    try {
                        normalized = Curriculum.normalize(book);
                        verifyReferenceIdentity(book.info(), normalized.info());
                        for (var table : book.tables().entrySet()) {
                            var rows = table.getValue();
                            for (int i = 0; i < rows.size(); i++)
                                verifyReferenceIdentity(rows.get(i), normalized.rows(table.getKey()).get(i));
                        }
                        ImageReferences.validateBook(book, imageKeys, hasImage);
                    }
                    catch (Curriculum.Invalid | NullPointerException failure) { throw invalid(); }
                }
                books++;
                lessons += book.rows("Lessons").size();
                words += book.rows("Vocabulary").size();
            } else if (path.startsWith("lessons/")) {
                var lesson = read(file, Lesson.class);
                if (lesson == null || lesson.id() == null || lesson.updatedAt() == null || lesson.revision() < 0
                    || !path.equals("lessons/" + lesson.id() + ".json") || lesson.draft() == null || lesson.draft().cards() == null) throw invalid();
                if (validate) {
                    try {
                        LessonDecks.normalize(lesson.draft());
                        ImageReferences.validateLesson(lesson.draft(), hasImage);
                    }
                    catch (Lesson.Invalid | RoomError failure) { throw invalid(); }
                }
                lessons++;
                words += lesson.draft().cards().size();
            } else if (path.startsWith("pupils/")) {
                var pupil = read(file, Pupil.class);
                try {
                    if (!path.equals("pupils/" + Pupil.validate(pupil).id() + ".json")) throw invalid();
                } catch (RoomError failure) { throw invalid(); }
            } else if (path.equals("website-settings.json") && validate) {
                var settings = read(file, WebsiteSettings.class);
                try { WebsiteSettingsStore.validate(settings, root.resolve("website-logos")); }
                catch (RoomError failure) { throw invalid(); }
            } else if (path.endsWith(".png")) {
                if (validate) checkPng(file, check);
                images++;
            }
        }
        return new Counts(books, lessons, words, images, bytes);
    }

    void verifyInstalled(Path root, Manifest manifest, Runnable check) throws IOException {
        byte[] buffer = new byte[BUFFER_SIZE];
        for (Entry entry : manifest.files()) {
            try (var input = Files.newInputStream(root.resolve(entry.path()), NOFOLLOW_LINKS)) {
                if (!entry.equals(copy(entry.path(), input, OutputStream.nullOutputStream(), entry.size(), buffer, check))) throw invalid();
            }
        }
    }

    <T> T read(Path file, Class<T> type) throws IOException {
        if (Files.size(file) > MAX_DOCUMENT) throw tooLarge();
        try {
            try (var input = Files.newInputStream(file, NOFOLLOW_LINKS); var parser = json.createParser(input)) {
                int depth = 0;
                int tokens = 0;
                for (var token = parser.nextToken(); token != null; token = parser.nextToken()) {
                    if (++tokens > 700_000 || token.isStructStart() && ++depth > 16) throw tooLarge();
                    if (token.isStructEnd()) depth--;
                }
            }
            try (var input = Files.newInputStream(file, NOFOLLOW_LINKS)) {
                return json.readValue(input, type);
            }
        } catch (tools.jackson.core.JacksonException failure) {
            throw invalid();
        }
    }

    private static void verifyReferenceIdentity(Curriculum.Row raw, Curriculum.Row normalized) {
        if (raw.lessons() == null || !raw.lessons().equals(normalized.lessons())) throw invalid();
        for (String field : normalized.fields().keySet()) {
            if ((field.endsWith("_code") || field.equals("image_key")) &&
                !java.util.Objects.equals(raw.get(field), normalized.get(field))) throw invalid();
        }
        for (String field : raw.fields().keySet()) {
            if ((field.endsWith("_code") || field.equals("image_key")) && !normalized.fields().containsKey(field) &&
                !"".equals(raw.get(field))) throw invalid();
        }
    }

    private static void checkPng(Path file, Runnable check) throws IOException {
        try (var values = new DataInputStream(Files.newInputStream(file, NOFOLLOW_LINKS))) {
            if (values.readLong() != 0x89504e470d0a1a0aL || values.readInt() != 13 || values.readInt() != 0x49484452) throw invalid();
            int width = values.readInt();
            int height = values.readInt();
            if (width <= 0 || height <= 0 || (long) width * height > 16_000_000) throw invalid();
            values.skipNBytes(9); // Remaining IHDR fields and CRC.
            boolean pixels = false;
            for (int chunks = 0; chunks < 16_384; chunks++) {
                check.run();
                int length = values.readInt();
                int type = values.readInt();
                if (length < 0 || length > MAX_IMAGE) throw invalid();
                if (type == 0x49454e44) { // IEND
                    if (length != 0 || !pixels) throw invalid();
                    values.readInt();
                    if (values.read() != -1) throw invalid();
                    return;
                }
                if (type == 0x49444154) pixels |= length > 0; // IDAT
                else if (length > 256 * 1024 || type == 0x69434350 || type == 0x7a545874 || type == 0x69545874)
                    throw invalid(); // Meyu encodes PNG assets without embedded compressed metadata.
                values.skipNBytes(length + 4L);
            }
            throw invalid();
        } catch (EOFException failure) {
            throw invalid();
        }
    }

    // The standard ZipFile API does not expose external attributes. Read the classic ZIP central
    // directory before opening entries so UNIX links and Windows reparse points are rejected.
    private void validateCentralDirectory(Path file, Runnable check) throws IOException {
        try (var zip = new RandomAccessFile(file.toFile(), "r")) {
            long end = zip.length() - 22;
            if (zip.length() > maxCompressed) throw tooLarge();
            if (end < 0) throw invalid();
            // Format v1 writes archives without a ZIP comment, split volumes or ZIP64.
            zip.seek(end);
            if (unsignedInt(zip) != 0x06054b50L || unsignedShort(zip) != 0 || unsignedShort(zip) != 0) throw invalid();
            int count = unsignedShort(zip);
            if (count != unsignedShort(zip) || count < 1) throw invalid();
            if (count > maxEntries + 1) throw tooLarge();
            long length = unsignedInt(zip);
            long central = unsignedInt(zip);
            if (unsignedShort(zip) != 0 || central + length != end) throw invalid();
            zip.seek(central);
            for (int i = 0; i < count; i++) {
                check.run();
                if (end - zip.getFilePointer() < 46 || unsignedInt(zip) != 0x02014b50L) throw invalid();
                int madeBy = unsignedShort(zip) >>> 8;
                zip.skipBytes(2);
                int flags = unsignedShort(zip);
                if ((flags & 1) != 0) throw invalid();
                zip.skipBytes(10);
                long compressed = unsignedInt(zip);
                zip.skipBytes(4);
                int name = unsignedShort(zip), extra = unsignedShort(zip), comment = unsignedShort(zip);
                if (unsignedShort(zip) != 0) throw invalid();
                zip.skipBytes(2);
                long attributes = unsignedInt(zip);
                long start = unsignedInt(zip);
                int unixType = (int) ((attributes >>> 16) & 0xf000);
                if ((madeBy == 3 && unixType != 0 && unixType != 0x8000)
                    || unixType == 0xa000 || (attributes & 0x400) != 0 || start >= central) throw invalid();
                long next = zip.getFilePointer() + name + extra + comment;
                if (next > end || name == 0 || name > 160) throw invalid();
                byte[] centralName = new byte[name];
                zip.readFully(centralName);
                zip.seek(start);
                if (central - start < 30 || unsignedInt(zip) != 0x04034b50L) throw invalid();
                zip.skipBytes(22);
                int localName = unsignedShort(zip), localExtra = unsignedShort(zip);
                if (localName != name || zip.getFilePointer() + localName + localExtra + compressed > central) throw invalid();
                byte[] local = new byte[localName];
                zip.readFully(local);
                if (!java.util.Arrays.equals(centralName, local)) throw invalid();
                zip.seek(next);
            }
            if (zip.getFilePointer() != end) throw invalid();
        } catch (java.io.EOFException failure) {
            throw invalid();
        }
    }

    private static int unsignedShort(RandomAccessFile file) throws IOException {
        return Short.toUnsignedInt(Short.reverseBytes(file.readShort()));
    }

    private static long unsignedInt(RandomAccessFile file) throws IOException {
        return Integer.toUnsignedLong(Integer.reverseBytes(file.readInt()));
    }

    static long transfer(InputStream input, OutputStream output, long max, byte[] buffer, Runnable check) throws IOException {
        check.run();
        long total = 0;
        for (int size; (size = input.read(buffer)) != -1;) {
            check.run();
            if (size > max - total) throw tooLarge();
            output.write(buffer, 0, size);
            total += size;
        }
        check.run();
        return total;
    }

    private static Entry copy(String path, InputStream input, OutputStream output, long limit, byte[] buffer, Runnable check)
            throws IOException {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            long size = transfer(input, new DigestOutputStream(output, digest), limit, buffer, check);
            return new Entry(path, size, HexFormat.of().formatHex(digest.digest()));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static long cap(String path) { return path.endsWith(".json") ? MAX_DOCUMENT : MAX_IMAGE; }

    static boolean allowed(String path) {
        return path != null && (path.equals("curriculum-images.json") || path.equals("website-settings.json")
            || VALID_PATH.matcher(path).matches());
    }

    static RoomError invalid() { return new RoomError(BAD_REQUEST, "BACKUP_INVALID"); }
    static RoomError tooLarge() { return new RoomError(PAYLOAD_TOO_LARGE, "BACKUP_LIMIT"); }

    private static final class LimitedOutput extends OutputStream {
        private final OutputStream target;
        private long remaining;

        LimitedOutput(OutputStream target, long remaining) { this.target = target; this.remaining = remaining; }
        @Override public void write(int value) throws IOException { take(1); target.write(value); }
        @Override public void write(byte[] bytes, int offset, int size) throws IOException { take(size); target.write(bytes, offset, size); }

        private void take(int size) {
            if (size > remaining) throw tooLarge();
            remaining -= size;
        }
    }
}
