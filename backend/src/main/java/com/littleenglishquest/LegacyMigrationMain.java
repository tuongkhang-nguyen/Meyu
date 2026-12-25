package com.littleenglishquest;

import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import com.littleenglishquest.MigrationRepositories.Owner;
import tools.jackson.databind.json.JsonMapper;

/** Explicit offline entry point. Deliberately does not create a Spring application context. */
public final class LegacyMigrationMain {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final Set<String> COMMANDS = Set.of("schema", "inventory", "dry-run", "apply", "verify");

    private LegacyMigrationMain() {}

    public static void main(String[] args) {
        // Keep stdout machine-readable even when the JDBC pool or Flyway emits normal startup logs.
        var reportOutput = System.out;
        System.setOut(System.err);
        try {
            var report = execute(args, System.getenv());
            reportOutput.println(JSON.writerWithDefaultPrettyPrinter().writeValueAsString(report));
            System.err.println("MT1.2A " + report.get("operation") + " · " + report.get("status"));
        } catch (Exception failure) {
            String code = LegacyPostgresMigration.errorCode(failure);
            reportOutput.println(JSON.writeValueAsString(Map.of("status", "FAILED", "error", code)));
            System.err.println("MT1.2A · " + code);
            System.exit(1);
        }
    }

    static Map<String, Object> execute(String[] args, Map<String, String> env) throws Exception {
        if (args.length == 0 || !COMMANDS.contains(args[0]) || !"true".equals(env.get("MEYU_MIGRATION_ENABLED")))
            throw new MigrationFailure("OFFLINE_MIGRATION_OPT_IN_REQUIRED");
        String command = args[0];
        var allowed = switch (command) {
            case "schema" -> Set.of("--confirm-db");
            case "inventory" -> Set.of("--source", "--scratch");
            case "dry-run" -> Set.of("--source", "--scratch", "--teacher", "--confirm-db", "--source-only");
            case "apply" -> Set.of("--source", "--scratch", "--teacher", "--confirm-db", "--confirm-sha256", "--object-dir", "--confirm-storage");
            case "verify" -> Set.of("--source", "--scratch", "--teacher", "--confirm-db", "--object-dir", "--confirm-storage");
            default -> throw new MigrationFailure("INVALID_COMMAND");
        };
        Map<String, String> options = new LinkedHashMap<>();
        for (int i = 1; i < args.length; i += 2) {
            if (i + 1 == args.length || !allowed.contains(args[i]) || options.putIfAbsent(args[i], args[i + 1]) != null)
                throw new MigrationFailure("INVALID_COMMAND_OPTIONS");
        }
        var report = new LinkedHashMap<String, Object>();
        report.put("operation", command);
        if (command.equals("schema")) {
            try (var db = database(env, options)) {
                report.put("migrationsExecuted", db.schema());
                report.put("status", "SCHEMA_VALIDATED");
                return report;
            }
        }
        Path input = Path.of(required(options, "--source"));
        Path scratch = Path.of(required(options, "--scratch"));
        var defaults = LegacyMigrationSource.Limits.DEFAULT;
        var limits = new LegacyMigrationSource.Limits(number(env, "MEYU_MIGRATION_ZIP_BYTES", defaults.zipBytes()),
            number(env, "MEYU_MIGRATION_SOURCE_BYTES", defaults.totalBytes()),
            Math.toIntExact(number(env, "MEYU_MIGRATION_FILE_LIMIT", defaults.entries())),
            Duration.ofSeconds(number(env, "MEYU_MIGRATION_SOURCE_SECONDS", defaults.timeout().toSeconds())));
        try (var source = LegacyMigrationSource.open(input, scratch, JSON, limits)) {
            report.put("inventory", source.inventory);
            if (command.equals("inventory")) {
                report.put("status", "SOURCE_VALIDATED");
                return report;
            }
            var owner = new Owner(UUID.fromString(required(options, "--teacher")));
            report.put("targetTeacher", owner.id());
            var plan = new MigrationProjection(source, owner);
            report.put("plannedObjects", plan.objects().size());
            if (command.equals("dry-run") && "true".equals(options.get("--source-only"))) {
                report.put("status", "SOURCE_VALIDATED_TARGET_UNCHECKED");
                return report;
            }
            try (var db = database(env, options)) {
                var migration = new LegacyPostgresMigration(db, JSON);
                if (command.equals("dry-run")) report.put("status", migration.dryRun(plan));
                else {
                    try (var storage = storage(env, options, input.toRealPath(), source.root)) {
                        var verification = command.equals("apply")
                            ? migration.apply(plan, required(options, "--confirm-sha256"), storage) : migration.verify(plan, storage);
                        report.put("verification", verification);
                        report.put("status", "RECONCILED");
                    }
                }
            }
        }
        return report;
    }

    private static PostgresMigrationDatabase database(Map<String, String> env, Map<String, String> options) throws java.sql.SQLException {
        return new PostgresMigrationDatabase(env.get("MEYU_PG_URL"), env.get("MEYU_PG_USER"), env.get("MEYU_PG_PASSWORD"),
            required(options, "--confirm-db"), Math.toIntExact(number(env, "MEYU_PG_POOL_MAX", 5)));
    }

    private static MigrationImageStorage storage(Map<String, String> env, Map<String, String> options, Path source, Path staging)
            throws java.io.IOException {
        long maxBytes = number(env, "MEYU_MIGRATION_OBJECT_BYTES", 64L << 20);
        if (maxBytes < 24 || maxBytes > 64L << 20) throw new MigrationFailure("INVALID_OBJECT_SIZE_LIMIT");
        String provider = env.getOrDefault("MEYU_MIGRATION_STORAGE", "local");
        if (provider.equals("supabase")) {
            String confirmed = required(options, "--confirm-storage");
            if (!"true".equals(env.get("MEYU_MIGRATION_SUPABASE_DEV")) || !confirmed.equals(env.get("MEYU_SUPABASE_URL")))
                throw new MigrationFailure("TEST_STORAGE_CONFIRMATION_REQUIRED");
            long seconds = number(env, "MEYU_STORAGE_TIMEOUT_SECONDS", 15);
            if (seconds < 1 || seconds > 120) throw new MigrationFailure("INVALID_STORAGE_TIMEOUT");
            return new SupabaseMigrationStorage(JSON, URI.create(confirmed), env.get("MEYU_STORAGE_SERVICE_KEY"),
                Duration.ofSeconds(seconds), maxBytes);
        }
        if (!provider.equals("local")) throw new MigrationFailure("INVALID_STORAGE_PROVIDER");
        Path storage = resolvePotentialPath(Path.of(required(options, "--object-dir")));
        if (storage.startsWith(source) || storage.startsWith(staging) || source.startsWith(storage) || staging.startsWith(storage))
            throw new MigrationFailure("OBJECT_STORAGE_MUST_BE_ISOLATED");
        return new MigrationImageStorage.Local(storage, maxBytes);
    }

    private static Path resolvePotentialPath(Path path) throws java.io.IOException {
        path = path.toAbsolutePath().normalize();
        Path parent = path;
        while (!Files.exists(parent, java.nio.file.LinkOption.NOFOLLOW_LINKS)) parent = parent.getParent();
        return parent.toRealPath().resolve(parent.relativize(path));
    }

    private static String required(Map<String, String> options, String name) {
        String value = options.get(name);
        if (value == null || value.isBlank()) throw new MigrationFailure("REQUIRED_COMMAND_OPTION");
        return value;
    }

    private static long number(Map<String, String> env, String key, long fallback) {
        return env.containsKey(key) ? Long.parseLong(env.get(key)) : fallback;
    }
}
