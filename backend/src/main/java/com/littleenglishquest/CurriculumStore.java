package com.littleenglishquest;

import static com.littleenglishquest.Curriculum.*;
import static org.springframework.http.HttpStatus.*;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.json.JsonMapper;

@Service
class CurriculumStore {
    record Summary(String code, String title, String level, String edition, String description,
                   String imageKey, int unitCount, List<String> topics, Instant updatedAt, UUID coverId) {}
    record Asset(String key, String name, String tags, UUID id, UUID originalId) {
        Asset(String key, String name, String tags, UUID id) { this(key, name, tags, id, null); }
    }
    record Assets(List<Asset> items) {}
    record PdfSaved(Book book, int newImages, int reusedImages, int updated, int skipped, boolean coverSaved) {}
    record PdfImage(byte[] bytes, CurriculumPdf.Crop region, byte[] original) {}

    private final Path directory;
    private final Path assetsFile;
    private final JsonMapper json;
    private final LessonImages images;
    private final LessonStore lessons;

    CurriculumStore(@Value("${quest.data-dir}") String data, JsonMapper json, LessonImages images, LessonStore lessons) {
        directory = Path.of(data).resolve("curricula");
        assetsFile = Path.of(data).resolve("curriculum-images.json");
        this.json = json;
        this.images = images;
        this.lessons = lessons;
    }

    synchronized List<Summary> list() {
        var identifiers = uploadedImageIds();
        return books().stream().map(book -> {
            Row info = book.info();
            var units = book.rows("Units");
            var topics = units.stream().map(row -> row.get("title") + " " + row.get("topic")).toList();
            return new Summary(book.code(), info.get("title"), info.get("level"), info.get("edition"),
                info.get("description"), info.get("image_key"), units.size(), topics, updatedAt(book.code()),
                identifiers.getOrDefault(info.get("image_key"), uuid(info.get("image_key"))));
        }).sorted(Comparator.comparing(Summary::title, String.CASE_INSENSITIVE_ORDER)).toList();
    }

    private Instant updatedAt(String code) {
        try {
            return Files.getLastModifiedTime(path(code)).toInstant();
        } catch (IOException failure) {
            throw LessonStore.storageError();
        }
    }

    private List<Book> books() {
        if (!Files.isDirectory(directory)) return List.of();
        try (var files = Files.list(directory)) {
            return files.filter(path -> path.getFileName().toString().endsWith(".json")).map(path -> read(path, Book.class)).toList();
        } catch (IOException failure) {
            throw LessonStore.storageError();
        }
    }

    synchronized Book get(String code) {
        Book book = find(code);
        if (book == null) throw new RoomError(NOT_FOUND, "CURRICULUM_NOT_FOUND");
        return book;
    }

    synchronized Book find(String code) {
        Path path = path(code);
        return Files.exists(path) ? read(path, Book.class) : null;
    }

    synchronized Book save(Book input) {
        Book incoming = normalize(input);
        String code = incoming.code();
        Book old = find(code);
        if (old != null && !old.code().equals(code)) throw new RoomError(CONFLICT, "CURRICULUM_CODE_USED");
        long revision = old == null ? 0 : old.revision();
        if (revision != incoming.revision()) throw new RoomError(CONFLICT, "CURRICULUM_CHANGED");
        if (old != null && old.info().equals(incoming.info()) && old.tables().equals(incoming.tables())) return old;
        Book next = new Book(revision + 1, incoming.info(), incoming.tables());
        write(path(code), next);
        return next;
    }

    synchronized PdfSaved savePdfImages(String code, long revision, Map<String, PdfImage> selections,
                                       boolean replace, int total, String fingerprint, byte[] cover) {
        Book current = get(code);
        if (current.revision() != revision) throw new RoomError(CONFLICT, "CURRICULUM_CHANGED");
        var vocab = new LinkedHashMap<String, Row>();
        current.rows("Vocabulary").forEach(row -> vocab.put(row.get("vocabulary_code"), row));
        for (String key : selections.keySet()) {
            Row row = vocab.get(key);
            if (row == null || !replace && !row.get("image_key").isEmpty()) throw new RoomError(CONFLICT, "CURRICULUM_CHANGED");
        }
        var originalAssets = uploadedAssets();
        var assets = new ArrayList<>(originalAssets);
        var indexedIds = new java.util.HashSet<UUID>();
        assets.forEach(asset -> indexedIds.add(asset.id()));
        var written = new ArrayList<UUID>();
        boolean indexUpdated = false;
        int reused = 0, updated = 0;
        try {
            for (var entry : selections.entrySet()) {
                Row row = vocab.get(entry.getKey());
                var selection = entry.getValue();
                UUID originalId = null;
                if (selection.original() != null) {
                    var original = images.storePdfImage(selection.original());
                    originalId = original.id();
                    if (original.created()) written.add(originalId);
                }
                var image = images.storePdfImage(selection.bytes());
                if (image.created()) written.add(image.id());
                else reused++;
                String key = image.id().toString();
                if (indexedIds.add(image.id())) assets.add(new Asset(key, row.get("word"), code, image.id(), originalId));
                else if (originalId != null) {
                    for (int i = 0; i < assets.size(); i++) {
                        var asset = assets.get(i);
                        if (asset.id().equals(image.id()) && asset.originalId() == null)
                            assets.set(i, new Asset(asset.key(), asset.name(), asset.tags(), asset.id(), originalId));
                    }
                }
                var fields = new LinkedHashMap<>(row.fields());
                fields.put("image_key", key);
                if (selection.region() != null) {
                    var crop = selection.region();
                    fields.put("pdf_page", Integer.toString(crop.page()));
                    fields.put("crop_x", Double.toString(crop.x()));
                    fields.put("crop_y", Double.toString(crop.y()));
                    fields.put("crop_width", Double.toString(crop.width()));
                    fields.put("crop_height", Double.toString(crop.height()));
                    fields.put(PDF_HASH, fingerprint);
                }
                if (!fields.equals(row.fields())) {
                    vocab.put(entry.getKey(), new Row(fields, row.lessons()));
                    updated++;
                }
            }
            Row info = current.info();
            if (cover != null) {
                var image = images.storePdfImage(cover);
                if (image.created()) written.add(image.id());
                else reused++;
                String key = image.id().toString();
                if (indexedIds.add(image.id())) assets.add(new Asset(key, info.get("title"), code, image.id()));
                var fields = new LinkedHashMap<>(info.fields());
                fields.put("image_key", key);
                info = new Row(fields, info.lessons());
            }
            if (!assets.equals(originalAssets)) {
                write(assetsFile, new Assets(List.copyOf(assets)));
                indexUpdated = true;
            }
            var tables = new LinkedHashMap<>(current.tables());
            tables.put("Vocabulary", List.copyOf(vocab.values()));
            Book saved = save(new Book(revision, info, tables));
            return new PdfSaved(saved, written.size(), reused, updated, total - updated, cover != null);
        } catch (RuntimeException failure) {
            if (indexUpdated) {
                try { write(assetsFile, new Assets(originalAssets)); }
                catch (RuntimeException rollback) {
                    failure.addSuppressed(rollback);
                    // Keep valid library assets when reverting the index itself fails.
                    throw failure;
                }
            }
            for (UUID id : written) {
                try { images.removeUncommittedPdfImage(id); }
                catch (IOException cleanup) { failure.addSuppressed(cleanup); }
            }
            throw failure;
        }
    }

    synchronized void delete(String code, long revision) {
        Book old = get(code);
        if (old.revision() != revision) throw new RoomError(CONFLICT, "CURRICULUM_CHANGED");
        try {
            Files.delete(path(code));
        } catch (IOException failure) {
            throw LessonStore.storageError();
        }
    }

    synchronized List<Asset> assets() {
        var assets = new LinkedHashMap<String, Asset>();
        uploadedAssets().forEach(asset -> assets.put(asset.key(), asset));
        for (Lesson lesson : lessons.orderedLessons()) {
            for (Lesson.Card card : lesson.draft().cards()) {
                var picture = card.picture();
                if (picture == null || picture.kind() != Lesson.PictureKind.UPLOAD) continue;
                UUID id = uuid(picture.value());
                if (id != null) assets.putIfAbsent(id.toString(), new Asset(id.toString(), card.word(), lesson.draft().name(), id));
            }
        }
        for (Book book : books()) {
            String title = book.info().get("title");
            addReferencedAsset(assets, book.info(), title);
            for (Sheet sheet : SCHEMA.subList(1, SCHEMA.size())) {
                book.rows(sheet.name()).forEach(row -> addReferencedAsset(assets, row, title));
            }
        }
        return assets.values().stream().filter(asset -> available(asset.id())).toList();
    }

    synchronized List<Asset> referencedAssets(List<String> keys) {
        var ids = uploadedImageIds();
        return keys.stream().distinct().map(key -> {
            var picture = picture(key, ids);
            return picture == null ? null : new Asset(key, "", "", UUID.fromString(picture.value()));
        }).filter(java.util.Objects::nonNull).toList();
    }

    private static void addReferencedAsset(Map<String, Asset> assets, Row row, String title) {
        String key = row.get("image_key");
        UUID id = uuid(key);
        if (id == null || assets.containsKey(key)) return;
        String name = row.get("word");
        if (name.isEmpty()) name = row.get("title");
        if (name.isEmpty()) name = row.get("prompt");
        assets.put(key, new Asset(key, name, title, id));
    }

    synchronized Asset upload(String requestedKey, String inputName, String inputTags, MultipartFile file) {
        String key = Curriculum.text(requestedKey);
        String name = Curriculum.text(inputName);
        String tags = Curriculum.text(inputTags);
        if ((!key.isEmpty() && (!CODE.matcher(key).matches() || uuid(key) != null))
            || name.isEmpty() || name.length() > 100 || tags.length() > 240) {
            throw new RoomError(BAD_REQUEST, "CURRICULUM_IMAGE_FIELDS");
        }
        var items = new ArrayList<>(uploadedAssets());
        if (items.stream().anyMatch(asset -> asset.key().equalsIgnoreCase(key))) throw new RoomError(CONFLICT, "CURRICULUM_CODE_USED");
        UUID id = UUID.fromString(images.upload(file).value());
        var asset = new Asset(key.isEmpty() ? id.toString() : key, name, tags, id);
        items.add(asset);
        try {
            write(assetsFile, new Assets(List.copyOf(items)));
        } catch (RoomError error) {
            try {
                Files.deleteIfExists(images.get(id));
            } catch (IOException | RoomError failure) {
                error.addSuppressed(failure);
            }
            throw error;
        }
        return asset;
    }

    synchronized Map<String, UUID> uploadedImageIds() {
        var identifiers = new LinkedHashMap<String, UUID>();
        uploadedAssets().forEach(asset -> identifiers.put(asset.key(), asset.id()));
        return identifiers;
    }

    Lesson.Picture picture(String key, Map<String, UUID> ids) {
        UUID id = ids.get(key);
        if (id == null) id = uuid(key);
        return id == null || !available(id) ? null : new Lesson.Picture(Lesson.PictureKind.UPLOAD, id.toString());
    }

    private boolean available(UUID id) {
        try {
            images.get(id);
            return true;
        } catch (RoomError error) {
            if (error.status == NOT_FOUND) return false;
            throw error;
        }
    }

    private static UUID uuid(String value) {
        if (value == null || value.length() != 36) return null;
        try {
            return UUID.fromString(value);
        } catch (IllegalArgumentException failure) {
            return null;
        }
    }

    private List<Asset> uploadedAssets() {
        return Files.exists(assetsFile) ? read(assetsFile, Assets.class).items() : List.of();
    }

    private Path path(String code) {
        if (code == null || !CODE.matcher(code).matches()) throw new RoomError(BAD_REQUEST, "CURRICULUM_CODE");
        return directory.resolve("book-" + code.toLowerCase(Locale.ROOT) + ".json");
    }

    private <T> T read(Path path, Class<T> type) {
        try {
            return json.readValue(Files.readAllBytes(path), type);
        } catch (IOException | tools.jackson.core.JacksonException failure) {
            throw LessonStore.storageError();
        }
    }

    private void write(Path target, Object value) {
        Path parent = target.toAbsolutePath().getParent();
        try {
            Files.createDirectories(parent);
            Path temporary = Files.createTempFile(parent, "curriculum-", ".tmp");
            try {
                Files.write(temporary, json.writeValueAsBytes(value));
                Files.move(temporary, target.toAbsolutePath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } finally {
                Files.deleteIfExists(temporary);
            }
        } catch (IOException | tools.jackson.core.JacksonException failure) {
            throw LessonStore.storageError();
        }
    }
}
