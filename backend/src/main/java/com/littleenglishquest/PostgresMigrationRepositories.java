package com.littleenglishquest;

import static com.littleenglishquest.MigrationRepositories.*;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.postgresql.util.PGobject;
import tools.jackson.databind.json.JsonMapper;

final class PostgresMigrationRepositories implements PrivateData, SystemData, Ledger, AutoCloseable {
    private static final int BATCH_SIZE = 128;
    private final Connection connection;
    private final JsonMapper json;
    private PreparedStatement batch;
    private Table batchTable;
    private int pending;

    PostgresMigrationRepositories(Connection connection, JsonMapper json) {
        this.connection = connection;
        this.json = json;
    }

    void lockOwner(Owner owner) throws SQLException {
        // One transaction lock for this owner, including the first run before its ledger row exists.
        execute("SELECT pg_advisory_xact_lock(?)", owner.id().getMostSignificantBits() ^ owner.id().getLeastSignificantBits());
    }

    void lockSystem() throws SQLException { execute("SELECT pg_advisory_xact_lock(1296382293, 1201)"); }

    @Override public Run find(Owner owner, boolean lock) throws SQLException {
        try (var query = prepare("SELECT id, source_sha256, status FROM meyu.migration_runs WHERE target_teacher_id=?" +
            (lock ? " FOR UPDATE" : ""), owner.id()); var rows = query.executeQuery()) {
            return rows.next() ? new Run(rows.getObject(1, UUID.class), rows.getString(2), rows.getString(3)) : null;
        }
    }

    @Override public void begin(Owner owner, UUID run, String source) throws SQLException {
        execute("INSERT INTO meyu.teachers(id, display_name, status, migration_only) VALUES (?, 'Migration owner', 'LOCKED', true) ON CONFLICT DO NOTHING",
            owner.id());
        execute("INSERT INTO meyu.migration_runs(target_teacher_id,id,source_sha256,status) VALUES (?,?,?,'STAGING') "
            + "ON CONFLICT (target_teacher_id,id) DO UPDATE SET status='STAGING', error_code=NULL",
            owner.id(), run, source);
    }

    @Override public void complete(Owner owner, UUID run, Map<String, Long> counts) throws SQLException {
        execute("UPDATE meyu.migration_runs SET status='COMMITTED', counts_jsonb=?, completed_at=now(), error_code=NULL "
            + "WHERE target_teacher_id=? AND id=?", new Json(counts), owner.id(), run);
    }

    void failed(Owner owner, UUID run, String error) throws SQLException {
        execute("UPDATE meyu.migration_runs SET status='FAILED', error_code=? "
            + "WHERE target_teacher_id=? AND id=? AND status <> 'COMMITTED'", error, owner.id(), run);
    }

    void reserve(Owner owner, UUID run, List<MigrationProjection.ObjectFile> objects) throws SQLException {
        String sql = """
            INSERT INTO meyu.storage_operations (teacher_id,id,run_id,idempotency_key,object_key,asset_id,sha256,bytes,state)
            VALUES (?,?,?,?,?,?,?,?,'STAGED') ON CONFLICT (teacher_id,id) DO NOTHING
            """;
        try (var statement = connection.prepareStatement(sql)) {
            int count = 0;
            for (var file : objects) {
                var operation = operation(run, file);
                bind(statement, owner.id(), operation, run, operation.toString(), file.key().path(), file.key().asset(),
                    file.image().metadata().sha256(), file.image().metadata().bytes());
                statement.addBatch();
                if (++count % BATCH_SIZE == 0) statement.executeBatch();
            }
            if (count % BATCH_SIZE != 0) statement.executeBatch();
        }
    }

    void assetStatus(Owner owner, UUID run, MigrationProjection.ObjectFile file, String state) throws SQLException {
        lockOwner(owner);
        execute("""
            UPDATE meyu.storage_operations op SET state=?, attempts=attempts+1 WHERE op.teacher_id=? AND op.run_id=? AND op.id=?
                AND EXISTS (SELECT 1 FROM meyu.migration_runs run
                    WHERE run.target_teacher_id=op.teacher_id AND run.id=op.run_id AND run.status <> 'COMMITTED')
            """,
            state, owner.id(), run, operation(run, file));
    }

    long verified(Owner owner, UUID run) throws SQLException {
        try (var statement = prepare("SELECT count(*) FROM meyu.storage_operations WHERE teacher_id=? AND run_id=? AND state='VERIFIED'",
                owner.id(), run); var result = statement.executeQuery()) {
            result.next();
            return result.getLong(1);
        }
    }

    private static UUID operation(UUID run, MigrationProjection.ObjectFile file) {
        return MigrationProjection.id("storage", run, file.key().path());
    }

    @Override public void insert(Owner owner, Row row) throws SQLException {
        requireScope(row.table(), true);
        if (batchTable != row.table()) {
            flush();
            if (batch != null) batch.close();
            batch = connection.prepareStatement(insertSql(row, true));
            batchTable = row.table();
        }
        bind(batch, values(row, owner).toArray());
        batch.addBatch();
        if (++pending == BATCH_SIZE) flush();
    }

    void flush() throws SQLException {
        if (pending == 0) return;
        batch.executeBatch();
        pending = 0;
    }

    @Override public boolean matches(Owner owner, Row row) throws SQLException {
        requireScope(row.table(), true);
        return exists(row, owner);
    }

    @Override public long count(Owner owner, Table table) throws SQLException {
        requireScope(table, true);
        try (var query = prepare("SELECT count(*) FROM " + table.sql() + " WHERE teacher_id=?", owner.id());
             var rows = query.executeQuery()) {
            rows.next();
            return rows.getLong(1);
        }
    }

    @Override public void insertIfAbsent(Row row) throws SQLException {
        requireScope(row.table(), false);
        execute(insertSql(row, false) + " ON CONFLICT (id) DO NOTHING", values(row, null).toArray());
    }

    @Override public boolean matches(Row row) throws SQLException {
        requireScope(row.table(), false);
        return exists(row, null);
    }

    @Override public boolean containsId(Row row) throws SQLException {
        requireScope(row.table(), false);
        return selectExists("SELECT 1 FROM " + row.table().sql() + " WHERE id=?", row.fields().get("id"));
    }

    private boolean exists(Row row, Owner owner) throws SQLException {
        var terms = new ArrayList<String>();
        if (owner != null) terms.add("teacher_id=?");
        row.fields().keySet().forEach(name -> terms.add(name + (row.table().keyColumn(name) ? "=?" : " IS NOT DISTINCT FROM ?")));
        return selectExists("SELECT 1 FROM " + row.table().sql() + " WHERE " + String.join(" AND ", terms), values(row, owner).toArray());
    }

    private boolean selectExists(String sql, Object... values) throws SQLException {
        try (var query = prepare(sql, values); var rows = query.executeQuery()) { return rows.next(); }
    }

    private static String insertSql(Row row, boolean scoped) {
        var columns = new ArrayList<String>(row.fields().keySet());
        if (scoped) columns.addFirst("teacher_id");
        return "INSERT INTO " + row.table().sql() + " (" + String.join(",", columns) + ") VALUES ("
            + String.join(",", Collections.nCopies(columns.size(), "?")) + ")";
    }

    private static List<Object> values(Row row, Owner owner) {
        var values = new ArrayList<>(row.fields().values());
        if (owner != null) values.addFirst(owner.id());
        return values;
    }

    private void execute(String sql, Object... values) throws SQLException {
        try (var statement = prepare(sql, values)) { statement.execute(); }
    }

    private PreparedStatement prepare(String sql, Object... values) throws SQLException {
        var query = connection.prepareStatement(sql);
        try {
            bind(query, values);
            return query;
        } catch (SQLException | RuntimeException failure) {
            query.close();
            throw failure;
        }
    }

    private void bind(PreparedStatement query, Object... values) throws SQLException {
        for (int i = 0; i < values.length; i++) {
            Object value = values[i];
            if (value instanceof Json document) {
                var jsonb = new PGobject();
                jsonb.setType("jsonb");
                jsonb.setValue(json.writeValueAsString(document.value()));
                value = jsonb;
            }
            query.setObject(i + 1, value);
        }
    }

    private static void requireScope(Table table, boolean scope) {
        if (table.privateData() != scope) throw new IllegalArgumentException("Invalid migration repository scope");
    }

    @Override public void close() throws SQLException { if (batch != null) batch.close(); }
}
