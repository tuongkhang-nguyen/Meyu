package com.littleenglishquest;

import static org.assertj.core.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import tools.jackson.databind.json.JsonMapper;

class LegacyMigrationFoundationTest {
    @TempDir Path temporary;
    private final JsonMapper json = JsonMapper.builder().build();

    @Test
    void legacyStartsWithNoDataSourceJpaOrFlyway() {
        try (var legacy = new SpringApplicationBuilder(QuestApplication.class)
            .run("--server.port=0", "--quest.data-dir=" + temporary.resolve("legacy"), "--quest.persistence.mode=legacy",
                "--quest.cloud-backup.enabled=false", "--QUEST_DEPLOYMENT_BACKUP=false", "--QUEST_DEPLOYMENT_RECOVERY=false",
                "--QUEST_SHUTDOWN_BACKUP_ENABLED=false")) {
            assertThat(legacy.getBeansOfType(DataSource.class)).isEmpty();
            assertThat(legacy.getBeansOfType(jakarta.persistence.EntityManagerFactory.class)).isEmpty();
            assertThat(legacy.getBeansOfType(Flyway.class)).isEmpty();
            assertThat(legacy.getBean(LessonStore.class)).isNotNull();
            assertThat(legacy.getBean(CurriculumStore.class)).isNotNull();
        }
    }

    @Test
    void postgresWebProfileFailsClosedAndNonlocalDatabaseIsRefusedBeforeConnection() {
        assertThatThrownBy(() -> new SpringApplicationBuilder(QuestApplication.class)
            .run("--server.port=0", "--spring.profiles.active=postgres-production", "--quest.data-dir=" + temporary.resolve("legacy")))
            .hasStackTraceContaining("MT1.2A supports PostgreSQL only through the offline migration command");
        assertThatThrownBy(() -> new PostgresMigrationDatabase("jdbc:postgresql://example.invalid:5432/meyu_mt12a_test",
            "teacher", "placeholder", "meyu_mt12a_test", 2)).hasMessage("INVALID_TEST_DATABASE");
        assertThatThrownBy(() -> new PostgresMigrationDatabase("jdbc:postgresql://127.0.0.1:5432/meyu",
            "teacher", "placeholder", "meyu", 2)).hasMessage("INVALID_TEST_DATABASE");
    }

    @Test
    void validatesLegacyArchiveAndOfflineDryRunNeverStartsTheApplication() throws Exception {
        Path legacy = Files.createDirectories(temporary.resolve("legacy"));
        Path scratch = Files.createDirectories(temporary.resolve("scratch"));
        UUID id = UUID.randomUUID();
        Path lessons = Files.createDirectory(legacy.resolve("lessons"));
        var draft = new Lesson(id, new Lesson.Draft("Empty draft", "", List.of()), Instant.parse("2026-01-01T00:00:00Z"), 5L);
        Path file = lessons.resolve(id + ".json");
        json.writeValue(file.toFile(), draft);
        byte[] before = Files.readAllBytes(file);
        Path zip = temporary.resolve("legacy.zip");
        new DataBackupArchive(json, 1L << 20, 2L << 20, 100).write(legacy, zip, "1.0.0", Instant.now(), () -> {});
        var env = Map.of("MEYU_MIGRATION_ENABLED", "true", "MEYU_PG_URL", "invalid",
            "QUEST_DEPLOYMENT_RECOVERY", "true", "QUEST_CLOUD_BACKUP_ENABLED", "true", "QUEST_SHUTDOWN_BACKUP_ENABLED", "true");
        String[] arguments = {"dry-run", "--source", zip.toString(), "--scratch", scratch.toString(), "--teacher",
            UUID.randomUUID().toString(), "--source-only", "true"};
        var report = LegacyMigrationMain.execute(arguments, env);
        assertThat(report.get("status")).isEqualTo("SOURCE_VALIDATED_TARGET_UNCHECKED");
        var inventory = (LegacyMigrationSource.Inventory) report.get("inventory");
        assertThat(inventory.counts()).containsEntry("emptyLegacyLessons", 1L);
        assertThat(inventory.lessonRevisions()).containsExactly(5L);
        assertThat(Files.readAllBytes(file)).isEqualTo(before);
        try (var paths = Files.list(scratch)) { assertThat(paths.toList()).isEmpty(); }
        assertThat(legacy.resolve(".meyu-backup")).doesNotExist();
        assertThatThrownBy(() -> LegacyMigrationMain.execute(arguments, Map.of())).hasMessage("OFFLINE_MIGRATION_OPT_IN_REQUIRED");
    }
}
