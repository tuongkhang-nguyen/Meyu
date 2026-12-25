package com.littleenglishquest;

import java.io.IOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.EnumMap;
import java.util.Map;
import com.littleenglishquest.MigrationRepositories.Run;
import com.littleenglishquest.MigrationRepositories.Table;
import tools.jackson.databind.json.JsonMapper;

final class LegacyPostgresMigration {
    private final PostgresMigrationDatabase database;
    private final JsonMapper json;

    LegacyPostgresMigration(PostgresMigrationDatabase database, JsonMapper json) {
        this.database = database;
        this.json = json;
    }

    record Verification(Map<String, Long> relationalCounts, int verifiedObjects) {}

    String dryRun(MigrationProjection plan) throws SQLException, IOException {
        return transaction(true, repo -> {
            var run = checkedRun(repo, plan, false);
            if (committed(run)) {
                compare(repo, plan);
                return "COMMITTED_DATA_MATCHES";
            }
            requireEmptyOwner(repo, plan);
            checkGlobals(repo, plan, false);
            return run == null ? "EMPTY_TARGET" : "RESUMABLE";
        });
    }

    Verification apply(MigrationProjection plan, String confirmedFingerprint, MigrationImageStorage storage) throws SQLException, IOException {
        if (!plan.source.inventory.sourceSha256().equals(confirmedFingerprint)) throw new MigrationFailure("SOURCE_CONFIRMATION_MISMATCH");
        boolean stage = transaction(false, repo -> {
            repo.lockOwner(plan.owner);
            var run = checkedRun(repo, plan, true);
            if (committed(run)) return false;
            requireEmptyOwner(repo, plan);
            checkGlobals(repo, plan, false);
            repo.begin(plan.owner, plan.runId, plan.source.inventory.sourceSha256());
            repo.reserve(plan.owner, plan.runId, plan.objects());
            return true;
        });
        if (stage) {
            try {
                for (var file : plan.objects()) {
                    try {
                        var expected = file.image().metadata();
                        var existing = storage.metadata(file.key());
                        if (existing.isEmpty()) {
                            storage.upload(file.key(), plan.source.root.resolve(file.image().path()), expected);
                            existing = storage.metadata(file.key());
                        }
                        MigrationImageStorage.verify(expected, existing);
                        transaction(false, repo -> { repo.assetStatus(plan.owner, plan.runId, file, "VERIFIED"); return null; });
                    } catch (IOException failure) {
                        try { transaction(false, repo -> { repo.assetStatus(plan.owner, plan.runId, file, "FAILED"); return null; }); }
                        catch (SQLException | IOException unavailable) { failure.addSuppressed(unavailable); }
                        throw failure;
                    }
                }
                transaction(false, repo -> {
                    repo.lockOwner(plan.owner);
                    repo.lockSystem();
                    if (committed(checkedRun(repo, plan, true))) return null;
                    requireEmptyOwner(repo, plan);
                    checkGlobals(repo, plan, false);
                    if (repo.verified(plan.owner, plan.runId) != plan.objects().size()) throw new MigrationFailure("STORAGE_NOT_VERIFIED");
                    plan.privateRows(row -> repo.insert(plan.owner, row));
                    repo.flush();
                    for (var row : plan.globals()) repo.insertIfAbsent(row);
                    compare(repo, plan);
                    repo.complete(plan.owner, plan.runId, plan.source.inventory.counts());
                    return null;
                });
            } catch (IOException | SQLException | RuntimeException failure) {
                String code = errorCode(failure);
                try { transaction(false, repo -> { repo.failed(plan.owner, plan.runId, code); return null; }); }
                catch (SQLException | IOException | RuntimeException unavailable) { failure.addSuppressed(unavailable); }
                // An uncertain commit or a failed verification never authorizes object deletion.
                throw failure;
            }
        }
        return verify(plan, storage);
    }

    Verification verify(MigrationProjection plan, MigrationImageStorage storage) throws SQLException, IOException {
        var counts = transaction(true, repo -> {
            if (!committed(checkedRun(repo, plan, false))) throw new MigrationFailure("MIGRATION_NOT_COMMITTED");
            if (repo.verified(plan.owner, plan.runId) != plan.objects().size()) throw new MigrationFailure("STORAGE_LEDGER_DRIFT");
            return compare(repo, plan);
        });
        for (var file : plan.objects()) MigrationImageStorage.verify(file.image().metadata(), storage.metadata(file.key()));
        return new Verification(counts, plan.objects().size());
    }

    private static Run checkedRun(PostgresMigrationRepositories repo, MigrationProjection plan, boolean lock) throws SQLException {
        var run = repo.find(plan.owner, lock);
        if (run != null && (!run.id().equals(plan.runId) || !run.source().equals(plan.source.inventory.sourceSha256())))
            throw new MigrationFailure("TARGET_BOUND_TO_DIFFERENT_SOURCE");
        return run;
    }

    private static boolean committed(Run run) { return run != null && "COMMITTED".equals(run.status()); }

    private static void requireEmptyOwner(PostgresMigrationRepositories repo, MigrationProjection plan) throws SQLException {
        for (var table : Table.values())
            if (table.privateData() && repo.count(plan.owner, table) != 0) throw new MigrationFailure("TARGET_HAS_PRIVATE_DATA");
    }

    private static void checkGlobals(PostgresMigrationRepositories repo, MigrationProjection plan, boolean required) throws SQLException {
        for (var row : plan.globals())
            if ((required || repo.containsId(row)) && !repo.matches(row)) throw new MigrationFailure("SYSTEM_DATA_CONFLICT");
    }

    private static Map<String, Long> compare(PostgresMigrationRepositories repo, MigrationProjection plan) throws IOException, SQLException {
        var expected = new EnumMap<Table, Long>(Table.class);
        plan.privateRows(row -> {
            if (!repo.matches(plan.owner, row)) throw new MigrationFailure("CONTENT_DRIFT_" + row.table().name());
            expected.merge(row.table(), 1L, Long::sum);
        });
        checkGlobals(repo, plan, true);
        var counts = new java.util.LinkedHashMap<String, Long>();
        for (var table : Table.values()) {
            if (!table.privateData()) continue;
            long count = repo.count(plan.owner, table);
            if (count != expected.getOrDefault(table, 0L)) throw new MigrationFailure("COUNT_DRIFT_" + table.name());
            counts.put(table.name().toLowerCase(java.util.Locale.ROOT), count);
        }
        for (var row : plan.globals()) counts.merge(row.table().name().toLowerCase(java.util.Locale.ROOT), 1L, Long::sum);
        return counts;
    }

    @FunctionalInterface private interface Work<T> {
        T run(PostgresMigrationRepositories repo) throws IOException, SQLException;
    }

    private <T> T transaction(boolean readOnly, Work<T> work) throws IOException, SQLException {
        try (var connection = database.connection(); var repo = new PostgresMigrationRepositories(connection, json)) {
            connection.setReadOnly(readOnly);
            connection.setTransactionIsolation(readOnly ? Connection.TRANSACTION_REPEATABLE_READ : Connection.TRANSACTION_READ_COMMITTED);
            connection.setAutoCommit(false);
            try {
                T result = work.run(repo);
                connection.commit();
                return result;
            } catch (IOException | SQLException | RuntimeException failure) {
                try { connection.rollback(); }
                catch (SQLException unavailable) { failure.addSuppressed(unavailable); }
                throw failure;
            }
        }
    }

    static String errorCode(Exception failure) {
        if (failure instanceof MigrationFailure migration) return migration.getMessage();
        if (failure instanceof RoomError room) return room.code;
        if (failure instanceof SQLException sql && sql.getSQLState() != null && sql.getSQLState().matches("[0-9A-Z]{5}"))
            return "DATABASE_" + sql.getSQLState();
        if (failure instanceof SQLException) return "DATABASE_ERROR";
        if (failure instanceof IOException) return "SOURCE_OR_STORAGE_IO";
        return "MIGRATION_FAILED";
    }
}
