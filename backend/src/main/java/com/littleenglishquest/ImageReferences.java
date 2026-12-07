package com.littleenglishquest;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Predicate;

final class ImageReferences {
    private ImageReferences() {}

    static UUID uuid(String value) {
        if (value == null || value.length() != 36) return null;
        try {
            UUID id = UUID.fromString(value);
            return id.toString().equalsIgnoreCase(value) ? id : null;
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }

    static UUID resolve(String key, Map<String, UUID> index) {
        UUID indexed = index.get(key);
        return indexed != null ? indexed : uuid(key);
    }

    static Map<String, UUID> index(List<CurriculumStore.Asset> assets, Predicate<UUID> exists) {
        var keys = new LinkedHashMap<String, UUID>();
        var unique = new HashSet<String>();
        for (int i = 0; i < assets.size(); i++) {
            var asset = assets.get(i);
            if (asset == null || asset.key() == null || !Curriculum.CODE.matcher(asset.key()).matches() ||
                !unique.add(asset.key().toLowerCase(Locale.ROOT)) || asset.id() == null ||
                uuid(asset.key()) != null && !asset.id().equals(uuid(asset.key())))
                throw indexIssue(i, "image_key", "Mã ảnh trong kho không hợp lệ hoặc bị trùng.");
            if (!exists.test(asset.id())) throw indexIssue(i, "id", "Kho ảnh thiếu tệp của mã “" + asset.key() + "”.");
            if (asset.originalId() != null && !exists.test(asset.originalId()))
                throw indexIssue(i, "originalId", "Kho ảnh thiếu ảnh gốc của mã “" + asset.key() + "”.");
            keys.put(asset.key(), asset.id());
        }
        return keys;
    }

    private static Curriculum.Invalid indexIssue(int position, String field, String message) {
        return new Curriculum.Invalid(List.of(new Curriculum.Issue("Kho ảnh", position + 2, field, message)));
    }

    static void validateBook(Curriculum.Book book, Map<String, UUID> index, Predicate<UUID> exists) {
        var issues = new ArrayList<Curriculum.Issue>();
        for (var sheet : Curriculum.SCHEMA) {
            var rows = sheet.name().equals("Curriculum") ? List.of(book.info()) : book.rows(sheet.name());
            for (int i = 0; i < rows.size(); i++) {
                var row = rows.get(i);
                String key = row.get("image_key");
                if (key.isEmpty()) continue;
                UUID id = resolve(key, index);
                if (id == null || !exists.test(id)) {
                    String reason = id == null ? "Mã ảnh không có trong kho" : "Không tìm thấy tệp ảnh";
                    issues.add(new Curriculum.Issue(sheet.name(), i + 2, "image_key",
                        row.get(sheet.key()) + " · " + reason + " “" + key + "”."));
                }
            }
        }
        if (!issues.isEmpty()) throw new Curriculum.Invalid(issues);
    }

    static void validateLesson(Lesson.Draft draft, Predicate<UUID> exists) {
        var issues = new ArrayList<Lesson.Issue>();
        for (int i = 0; i < draft.cards().size(); i++) {
            var picture = draft.cards().get(i).picture();
            if (picture != null && picture.kind() == Lesson.PictureKind.UPLOAD) {
                UUID id = uuid(picture.value());
                if (id == null || !id.toString().equals(picture.value()) || !exists.test(id))
                    issues.add(new Lesson.Issue(i, "picture", "IMAGE_NOT_FOUND"));
            }
        }
        if (!issues.isEmpty()) throw new Lesson.Invalid(issues);
    }
}
