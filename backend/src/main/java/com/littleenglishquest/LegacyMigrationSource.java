package com.littleenglishquest;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestOutputStream;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.UUID;
import tools.jackson.databind.json.JsonMapper;

final class LegacyMigrationSource implements AutoCloseable {
    record Limits(long zipBytes, long totalBytes, int entries, Duration timeout) {
        static final Limits DEFAULT = new Limits(512L << 20, 2L << 30, 30_000, Duration.ofMinutes(8));

        Limits {
            if (zipBytes <= 0 || totalBytes < zipBytes || entries < 1 || entries > 30_000 || timeout.isNegative()
                || timeout.isZero() || timeout.compareTo(Duration.ofHours(1)) > 0) throw new IllegalArgumentException("Invalid migration limits");
        }
    }
    record FileStamp(String path, long bytes, String sha256, Instant bookUpdatedAt) {}
    record Image(UUID id, String path, MigrationImageStorage.Metadata metadata) {}
    record Inventory(String sourceSha256, Map<String, Long> counts, List<Long> curriculumRevisions, List<Long> lessonRevisions,
                     List<String> warnings) {}

    final Path root;
    final List<FileStamp> files;
    final List<Image> images;
    final List<Image> logos;
    final List<CurriculumStore.Asset> aliases;
    final WebsiteSettings settings;
    final Inventory inventory;
    private final DataBackupArchive archive;

    static LegacyMigrationSource open(Path source, Path scratch, JsonMapper json, Limits limits) throws IOException {
        source = source.toRealPath();
        Path work = scratch.toRealPath();
        if (work.startsWith(source)) throw new IOException("Staging must be outside the source directory");
        Path root = Files.createTempDirectory(work, "mt12a-stage-");
        var archive = new DataBackupArchive(json, limits.zipBytes(), limits.totalBytes(), limits.entries());
        long started = System.nanoTime();
        Runnable check = () -> {
            if (System.nanoTime() - started >= limits.timeout().toNanos()) throw new MigrationFailure("SOURCE_TIMEOUT");
        };
        try {
            List<FileStamp> files;
            if (Files.isDirectory(source, NOFOLLOW_LINKS)) {
                files = collect(archive, source, root, limits, check);
                if (!files.equals(collect(archive, source, null, limits, check))) throw new MigrationFailure("SOURCE_CHANGED");
                archive.inspect(root, files.stream().map(FileStamp::path).toList(), true, check);
            } else if (Files.isRegularFile(source, NOFOLLOW_LINKS) && Files.size(source) <= limits.zipBytes()) {
                // The existing validated extractor owns ZIP paths, checksums, sizes and schema checks.
                var manifest = archive.extract(source, root, check);
                files = manifest.files().stream().map(file -> new FileStamp(file.path(), file.size(), file.sha256(),
                    file.path().startsWith("curricula/") ? manifest.createdAt().truncatedTo(ChronoUnit.MICROS) : null))
                    .sorted(java.util.Comparator.comparing(FileStamp::path)).toList();
            } else {
                throw new MigrationFailure("INVALID_SOURCE");
            }
            return new LegacyMigrationSource(root, archive, files, check);
        } catch (IOException | RuntimeException failure) {
            DataBackupService.cleanup(root);
            throw failure;
        }
    }

    private static List<FileStamp> collect(DataBackupArchive archive, Path source, Path output, Limits limits, Runnable check)
            throws IOException {
        if (Files.exists(source.resolve(".meyu-backup/transaction"), NOFOLLOW_LINKS))
            throw new MigrationFailure("SOURCE_RECOVERY_REQUIRED");
        List<String> paths = archive.inventory(source, check);
        var accepted = new java.util.HashSet<>(paths);
        for (var name : List.of("curricula", "lessons", "images", "website-logos")) {
            Path directory = source.resolve(name);
            if (Files.notExists(directory, NOFOLLOW_LINKS)) continue;
            try (var entries = Files.list(directory)) {
                for (var file : (Iterable<Path>) entries::iterator) {
                    check.run();
                    String basename = file.getFileName().toString();
                    String expected = name.equals("curricula") || name.equals("lessons") ? ".json" : ".png";
                    if (basename.toLowerCase(java.util.Locale.ROOT).endsWith(expected) && !accepted.contains(name + "/" + basename))
                        throw new MigrationFailure("INVALID_PERSISTENT_FILENAME");
                }
            }
        }
        long bytes = 0;
        byte[] buffer = new byte[64 * 1024];
        var files = new ArrayList<FileStamp>();
        for (String relative : paths) {
            check.run();
            Path file = source.resolve(relative);
            Instant updated = relative.startsWith("curricula/")
                ? Files.getLastModifiedTime(file, NOFOLLOW_LINKS).toInstant().truncatedTo(ChronoUnit.MICROS) : null;
            var digest = MigrationImageStorage.sha256();
            Path staged = output != null ? output.resolve(relative) : null;
            if (staged != null) Files.createDirectories(staged.getParent());
            try (var input = Files.newInputStream(file, NOFOLLOW_LINKS);
                 var out = staged == null ? OutputStream.nullOutputStream() : Files.newOutputStream(staged)) {
                long fileLimit = relative.endsWith(".json") ? 16L << 20 : 64L << 20;
                long size = DataBackupArchive.transfer(input, new DigestOutputStream(out, digest),
                    Math.min(fileLimit, limits.totalBytes() - bytes), buffer, check);
                bytes += size;
                files.add(new FileStamp(relative, size, HexFormat.of().formatHex(digest.digest()), updated));
            }
        }
        return List.copyOf(files);
    }

    private LegacyMigrationSource(Path root, DataBackupArchive archive, List<FileStamp> files, Runnable check) throws IOException {
        this.root = root;
        this.archive = archive;
        this.files = files;
        var images = new ArrayList<Image>();
        var logos = new ArrayList<Image>();
        var counts = new LinkedHashMap<String, Long>();
        for (String name : List.of("curricula", "Units", "Lessons", "Vocabulary", "Grammar", "Phonics", "Sentences",
            "contentLessonLinks", "standaloneLessons", "lessonCards", "emptyLegacyLessons", "images", "uniqueImageObjects",
            "imageAliases", "aliasesWithOriginal", "unreferencedImages", "logos", "websiteSettings", "bytes")) counts.put(name, 0L);
        var bookRevisions = new TreeSet<Long>();
        var lessonRevisions = new TreeSet<Long>();
        var digest = MigrationImageStorage.sha256();
        for (FileStamp file : files) {
            check.run();
            String frame = file.path() + "\n" + file.bytes() + "\n" + file.sha256() + "\n" + file.bookUpdatedAt() + "\n";
            digest.update(frame.getBytes(StandardCharsets.UTF_8));
            add(counts, "bytes", file.bytes());
            if (file.path().endsWith(".png")) {
                try (var input = Files.newInputStream(root.resolve(file.path()), NOFOLLOW_LINKS)) {
                    var metadata = MigrationImageStorage.png(input, file.bytes());
                    if (metadata.bytes() != file.bytes() || !metadata.sha256().equals(file.sha256())) throw new MigrationFailure("STAGING_CHANGED");
                    String filename = Path.of(file.path()).getFileName().toString();
                    var image = new Image(UUID.fromString(filename.substring(0, 36)), file.path(), metadata);
                    (file.path().startsWith("images/") ? images : logos).add(image);
                }
            }
        }
        this.images = List.copyOf(images);
        this.logos = List.copyOf(logos);
        aliases = contains("curriculum-images.json")
            ? List.copyOf(archive.read(root.resolve("curriculum-images.json"), CurriculumStore.Assets.class).items()) : List.of();
        settings = contains("website-settings.json") ? WebsiteSettingsStore.validate(
            archive.read(root.resolve("website-settings.json"), WebsiteSettings.class), root.resolve("website-logos")) : null;
        var referenced = new java.util.HashSet<UUID>();
        var keys = new HashMap<String, UUID>();
        for (var alias : aliases) {
            keys.put(alias.key(), alias.id());
            referenced.add(alias.id());
            if (alias.originalId() != null) {
                referenced.add(alias.originalId());
                add(counts, "aliasesWithOriginal", 1);
            }
        }
        for (FileStamp file : files) {
            check.run();
            if (file.path().startsWith("curricula/")) {
                var book = book(file);
                bookRevisions.add(book.revision());
                add(counts, "curricula", 1);
                reference(referenced, keys, book.info());
                book.tables().forEach((table, rows) -> {
                    add(counts, table, rows.size());
                    for (var row : rows) {
                        reference(referenced, keys, row);
                        add(counts, "contentLessonLinks", row.lessons().size());
                    }
                });
            } else if (file.path().startsWith("lessons/")) {
                var lesson = lesson(file);
                lessonRevisions.add(lesson.revision());
                add(counts, "standaloneLessons", 1);
                add(counts, "lessonCards", lesson.draft().cards().size());
                if (lesson.draft().cards().isEmpty()) add(counts, "emptyLegacyLessons", 1);
                for (var card : lesson.draft().cards())
                    if (card.picture() != null && card.picture().kind() == Lesson.PictureKind.UPLOAD)
                        referenced.add(UUID.fromString(card.picture().value()));
            }
        }
        add(counts, "images", images.size());
        add(counts, "uniqueImageObjects", images.stream().map(image -> image.metadata().sha256()).distinct().count());
        add(counts, "imageAliases", aliases.size());
        add(counts, "unreferencedImages", images.stream().filter(image -> !referenced.contains(image.id())).count());
        add(counts, "logos", logos.size());
        add(counts, "websiteSettings", settings != null ? 1 : 0);
        var warnings = new ArrayList<String>();
        if (counts.get("emptyLegacyLessons") > 0) warnings.add("EMPTY_LESSONS_PRESERVED");
        if (counts.get("unreferencedImages") > 0) warnings.add("UNREFERENCED_IMAGES_PRESERVED");
        if (counts.get("uniqueImageObjects") < counts.get("images")) warnings.add("DUPLICATE_IMAGES_MAPPED");
        inventory = new Inventory(HexFormat.of().formatHex(digest.digest()), java.util.Collections.unmodifiableMap(counts),
            List.copyOf(bookRevisions), List.copyOf(lessonRevisions), List.copyOf(warnings));
    }

    Curriculum.Book book(FileStamp file) throws IOException { return archive.read(root.resolve(file.path()), Curriculum.Book.class); }
    Lesson lesson(FileStamp file) throws IOException { return archive.read(root.resolve(file.path()), Lesson.class); }
    private boolean contains(String name) { return files.stream().anyMatch(file -> name.equals(file.path())); }

    private static void reference(java.util.Set<UUID> referenced, Map<String, UUID> keys, Curriculum.Row row) {
        UUID id = ImageReferences.resolve(row.get("image_key"), keys);
        if (id != null) referenced.add(id);
    }

    private static void add(Map<String, Long> counts, String key, long value) { counts.merge(key, value, Long::sum); }
    @Override public void close() { DataBackupService.cleanup(root); }
}
