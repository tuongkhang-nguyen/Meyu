package com.littleenglishquest;

import java.sql.SQLException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

final class MigrationRepositories {
    private MigrationRepositories() {}

    record Owner(UUID id) { Owner { Objects.requireNonNull(id); } }
    record Json(Object value) {}

    enum Table {
        IMAGE_ASSETS, IMAGE_ALIASES, LEGACY_ID_MAPPINGS,
        CURRICULA, CURRICULUM_UNITS, CURRICULUM_LESSONS, CURRICULUM_CONTENT, CURRICULUM_CONTENT_LESSONS,
        LESSONS, LESSON_CARDS,
        SYSTEM_LOGO_ASSETS, SYSTEM_SETTINGS;

        boolean privateData() { return this != SYSTEM_LOGO_ASSETS && this != SYSTEM_SETTINGS; }
        String sql() { return "meyu." + name().toLowerCase(java.util.Locale.ROOT); }

        boolean keyColumn(String name) {
            return switch (this) {
                case CURRICULUM_UNITS, CURRICULUM_LESSONS, CURRICULUM_CONTENT -> name.equals("curriculum_id") || name.equals("id");
                case CURRICULUM_CONTENT_LESSONS -> name.equals("curriculum_id") || name.equals("content_id") || name.equals("curriculum_lesson_id");
                case LESSON_CARDS -> name.equals("lesson_id") || name.equals("position");
                case LEGACY_ID_MAPPINGS -> name.equals("legacy_image_id");
                default -> name.equals("id");
            };
        }
    }

    record Row(Table table, Map<String, Object> fields) {
        static Row of(Table table, Object... fields) {
            var row = new LinkedHashMap<String, Object>();
            for (int i = 0; i < fields.length; i += 2) row.put((String) fields[i], fields[i + 1]);
            return new Row(table, java.util.Collections.unmodifiableMap(row));
        }
    }

    /** Scoped insert, comparison and counts for curricula, lessons, image metadata, aliases and legacy mappings. */
    interface PrivateData {
        void insert(Owner owner, Row row) throws SQLException;
        boolean matches(Owner owner, Row row) throws SQLException;
        long count(Owner owner, Table table) throws SQLException;
    }

    /** Global website settings and logos have their own namespace. */
    interface SystemData {
        void insertIfAbsent(Row row) throws SQLException;
        boolean matches(Row row) throws SQLException;
        boolean containsId(Row row) throws SQLException;
    }

    record Run(UUID id, String source, String status) {}
    interface Ledger {
        Run find(Owner owner, boolean lock) throws SQLException;
        void begin(Owner owner, UUID id, String source) throws SQLException;
        void complete(Owner owner, UUID id, Map<String, Long> counts) throws SQLException;
    }
}
