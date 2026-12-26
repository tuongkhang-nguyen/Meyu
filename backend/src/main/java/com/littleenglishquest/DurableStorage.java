package com.littleenglishquest;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileTime;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.flywaydb.core.Flyway;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Keeps the teaching data in Supabase when it is configured. The data directory is then only a cache: documents are
 * loaded at startup and images when they are first needed. The static methods fall back to plain files otherwise.
 */
@Component
final class DurableStorage {
    private static final org.slf4j.Logger LOG = LoggerFactory.getLogger(DurableStorage.class);
    private static final Map<Path, DurableStorage> ACTIVE = new ConcurrentHashMap<>();
    private static final int PARALLEL = 4;
    private static final String SCHEMA = "meyu_runtime";

    record Config(String jdbcUrl, String user, String password, URI storage, String key) {
        static Config of(String database, String password, String storage, String key) {
            URI url, origin;
            try {
                url = URI.create(database.strip());
                origin = URI.create(storage.strip());
            } catch (IllegalArgumentException invalid) { throw invalid("the addresses are not valid"); }
            // The dashboard shows the address with a [YOUR-PASSWORD] placeholder, which URI cannot parse either.
            if (!Set.of("postgresql", "postgres").contains(String.valueOf(url.getScheme())) || url.getHost() == null
                || url.getUserInfo() == null || url.getUserInfo().contains(":"))
                throw invalid("SUPABASE_DB_URL must look like postgresql://USER@HOST:5432/postgres, without the password");
            if (url.getPort() == 6543) throw invalid("SUPABASE_DB_URL must use the session pooler on port 5432");
            boolean localDatabase = loopback(url.getHost()), localStorage = loopback(origin.getHost());
            if (origin.getHost() == null || !"https".equals(origin.getScheme()) && !localStorage)
                throw invalid("SUPABASE_URL must be an https:// address");
            if (password.isBlank() || key.isBlank()) throw invalid("SUPABASE_DB_PASSWORD and SUPABASE_SECRET_KEY are required");
            return new Config("jdbc:postgresql://" + url.getHost() + ":" + (url.getPort() < 0 ? 5432 : url.getPort()) + url.getPath()
                + "?sslmode=" + (localDatabase ? "prefer" : "require"), url.getUserInfo(), password,
                URI.create(origin.getScheme() + "://" + origin.getRawAuthority()), key.strip());
        }
        private static boolean loopback(String host) { return "127.0.0.1".equals(host) || "localhost".equals(host); }
        private static IllegalStateException invalid(String reason) {
            return new IllegalStateException("Supabase is enabled but not configured: " + reason);
        }
        @Override public String toString() { return "Supabase configuration"; }
    }

    private record Entry(String sha256, long bytes, Instant modified) {}
    record Absent(int images, long bytes) {}

    private final Config config;
    private final Path root;
    private final Path work;
    private final Path marker;
    private final SupabaseObjects objects;
    private final Map<String, Entry> files = new ConcurrentHashMap<>();
    private final Map<String, Entry> pending = new LinkedHashMap<>();
    private final Set<String> stored = ConcurrentHashMap.newKeySet();
    private final Object[] downloads = new Object[64];
    private final ExecutorService transfers = Executors.newFixedThreadPool(PARALLEL, Thread.ofPlatform().daemon().name("meyu-supabase-", 0).factory());
    private volatile HikariDataSource pool;
    private long version;
    private volatile boolean stale;
    private volatile boolean replacing;

    @Autowired
    DurableStorage(Environment environment, DataMaintenance maintenance, JsonMapper json) {
        this(environment.getProperty("quest.supabase.enabled", Boolean.class, false) ? Config.of(
            environment.getProperty("SUPABASE_DB_URL", ""), environment.getProperty("SUPABASE_DB_PASSWORD", ""),
            environment.getProperty("SUPABASE_URL", ""), environment.getProperty("SUPABASE_SECRET_KEY", "")) : null, maintenance, json);
    }

    DurableStorage(Config config, DataMaintenance maintenance, JsonMapper json) {
        this.config = config;
        root = maintenance.root;
        work = maintenance.work;
        marker = work.resolve("supabase-cache");
        for (int i = 0; i < downloads.length; i++) downloads[i] = new Object();
        objects = config == null ? null : new SupabaseObjects(json, config.storage(), config.key());
        if (config == null) return;
        maintenance.awaitDatabase();
        ACTIVE.put(root, this);
    }

    boolean active() { return config != null; }

    // ---- Entry points for the stores. A path outside a Supabase-backed directory behaves like a plain file. ----

    static DurableStorage of(Path dataDirectory) { return ACTIVE.get(dataDirectory.toAbsolutePath().normalize()); }

    private static DurableStorage owner(Path file) {
        if (ACTIVE.isEmpty()) return null;
        Path parent = file.toAbsolutePath().normalize().getParent();
        var found = parent == null ? null : ACTIVE.get(parent);
        if (found == null && parent != null && parent.getParent() != null) found = ACTIVE.get(parent.getParent());
        return found == null || found.replacing ? null : found;
    }

    /** Moves a finished temporary file into place. A document is in the database before this returns; an image waits for flush. */
    static void install(Path temporary, Path target) throws IOException {
        var storage = owner(target);
        if (storage == null) move(temporary, target);
        else storage.save(temporary, target);
    }

    static void flush(Path anyFile) throws IOException {
        var storage = owner(anyFile);
        if (storage != null) storage.commit(Map.of(), List.of());
    }

    static boolean delete(Path file) throws IOException {
        var storage = owner(file);
        if (storage != null) storage.remove(storage.name(file));
        return Files.deleteIfExists(file);
    }

    static boolean exists(Path file) {
        if (Files.isRegularFile(file, NOFOLLOW_LINKS)) return true;
        var storage = owner(file);
        return storage != null && storage.files.containsKey(storage.name(file));
    }

    /** Makes the image available as a local file. The returned path does not exist when the image is unknown. */
    static Path local(Path file) {
        if (Files.isRegularFile(file, NOFOLLOW_LINKS)) return file;
        var storage = owner(file);
        if (storage != null) {
            try { storage.fetch(storage.name(file)); }
            catch (IOException failure) {
                LOG.warn("Could not load an image from Supabase ({})", failure.getMessage());
                throw LessonStore.storageError();
            }
        }
        return file;
    }

    /** Loads several images together instead of one round trip after another. */
    static void prefetch(Collection<Path> wanted) {
        var missing = wanted.stream().filter(file -> !Files.isRegularFile(file, NOFOLLOW_LINKS)).toList();
        var storage = missing.isEmpty() ? null : owner(missing.getFirst());
        if (storage == null) return;
        try { storage.fetchAll(missing.stream().map(storage::name).toList()); }
        catch (IOException failure) {
            LOG.warn("Could not load images from Supabase ({})", failure.getMessage());
            throw LessonStore.storageError();
        }
    }

    /** The known checksum, without downloading the image. */
    static String knownSha256(Path file) {
        var storage = owner(file);
        var entry = storage == null ? null : storage.files.get(storage.name(file));
        return entry == null ? null : entry.sha256();
    }

    // ---- Lifecycle ----

    synchronized void connect() throws IOException, SQLException {
        if (pool != null) return;
        var settings = new HikariConfig();
        settings.setPoolName("meyu-supabase");
        settings.setJdbcUrl(config.jdbcUrl());
        settings.setUsername(config.user());
        settings.setPassword(config.password());
        settings.setMaximumPoolSize(2);
        settings.setMinimumIdle(0);
        settings.setIdleTimeout(120_000);
        settings.setConnectionTimeout(15_000);
        settings.addDataSourceProperty("connectTimeout", "10");
        settings.addDataSourceProperty("socketTimeout", "60");
        var opened = new HikariDataSource(settings);
        try {
            Flyway.configure().dataSource(opened).defaultSchema(SCHEMA).schemas(SCHEMA).locations("classpath:db/runtime")
                .cleanDisabled(true).load().migrate();
            objects.requirePrivateBucket();
            try (var connection = opened.getConnection(); var query = connection.createStatement()) {
                try (var row = query.executeQuery("SELECT version FROM meyu_runtime.state WHERE id = 1")) {
                    row.next();
                    version = row.getLong(1);
                }
                try (var rows = query.executeQuery("SELECT sha256 FROM meyu_runtime.objects")) {
                    while (rows.next()) stored.add(rows.getString(1));
                }
            }
            pool = opened;
        } finally { if (pool == null) opened.close(); }
    }

    synchronized boolean empty() { return version == 0; }

    String productionCommit() throws SQLException {
        try (var connection = pool.getConnection(); var query = connection.createStatement();
             var row = query.executeQuery("SELECT production_commit FROM meyu_runtime.state WHERE id = 1")) {
            row.next();
            return row.getString(1);
        }
    }

    void claimProduction(String commit) throws SQLException {
        try (var connection = pool.getConnection();
             var update = connection.prepareStatement("UPDATE meyu_runtime.state SET production_commit = ? WHERE id = 1")) {
            update.setString(1, commit);
            update.executeUpdate();
        }
    }

    boolean stale() { return stale; }

    /** Makes the data directory match the database. The caller must keep other storage work out. */
    synchronized void load() throws IOException, SQLException {
        var next = new LinkedHashMap<String, Entry>();
        var documents = new LinkedHashMap<String, byte[]>();
        long read;
        try (var connection = pool.getConnection()) {
            connection.setAutoCommit(false);
            connection.setTransactionIsolation(Connection.TRANSACTION_REPEATABLE_READ);
            try (var query = connection.createStatement()) {
                try (var row = query.executeQuery("SELECT version FROM meyu_runtime.state WHERE id = 1")) {
                    row.next();
                    read = row.getLong(1);
                }
                try (var rows = query.executeQuery("SELECT path, sha256, bytes, modified_at, content FROM meyu_runtime.files")) {
                    while (rows.next()) {
                        String path = rows.getString(1);
                        if (!DataBackupArchive.allowed(path)) throw new IOException("Unexpected path in the database");
                        next.put(path, new Entry(rows.getString(2), rows.getLong(3), rows.getTimestamp(4).toInstant()));
                        byte[] content = rows.getBytes(5);
                        if (content != null) documents.put(path, content);
                    }
                }
            } finally {
                connection.rollback();
            }
        }
        var local = localFiles();
        if (!local.isEmpty() && !ownsDirectory())
            throw new IOException("The data directory holds other Meyu data; use an empty QUEST_DATA_DIR with Supabase");
        markDirectory();
        for (String path : local) {
            var entry = next.get(path);
            if (entry == null || !documents.containsKey(path) && Files.size(root.resolve(path)) != entry.bytes())
                Files.deleteIfExists(root.resolve(path));
        }
        for (var document : documents.entrySet()) {
            Path target = root.resolve(document.getKey());
            Files.createDirectories(target.getParent());
            Path temporary = Files.createTempFile(work, "supabase-", ".tmp");
            try {
                Files.write(temporary, document.getValue());
                place(temporary, target, next.get(document.getKey()));
            } finally { Files.deleteIfExists(temporary); }
        }
        files.keySet().retainAll(next.keySet());
        files.putAll(next);
        pending.clear();
        version = read;
        stale = false;
        LOG.info("SUPABASE_LOADED version={} documents={} images={}", read, documents.size(), next.size() - documents.size());
    }

    /** While a restore swaps the directory, the stores work on plain files and replaceAll publishes the result once. */
    void replacing(boolean value) { replacing = value; }

    synchronized void replaceAll(List<String> paths) throws IOException {
        var next = new LinkedHashMap<String, Entry>();
        for (String path : paths) next.put(path, describe(root.resolve(path)));
        upload(next);
        write(connection -> {
            try (var clear = connection.createStatement()) { clear.executeUpdate("DELETE FROM meyu_runtime.files"); }
            insert(connection, next, Map.of());
        });
        files.keySet().retainAll(next.keySet());
        files.putAll(next);
        pending.clear();
        markDirectory();
    }

    Absent absent() {
        int count = 0;
        long bytes = 0;
        for (var file : files.entrySet()) {
            if (Files.isRegularFile(root.resolve(file.getKey()), NOFOLLOW_LINKS)) continue;
            count++;
            bytes += file.getValue().bytes();
        }
        return new Absent(count, bytes);
    }

    /** A ZIP needs every image on disk. */
    void fetchEverything() throws IOException { fetchAll(List.copyOf(files.keySet())); }

    @PreDestroy void close() {
        if (config == null) return;
        ACTIVE.remove(root, this);
        transfers.shutdownNow();
        objects.close();
        if (pool != null) pool.close();
    }

    // ---- Changes ----

    private void save(Path temporary, Path target) throws IOException {
        String path = name(target);
        var entry = describe(temporary);
        if (!path.endsWith(".json")) {
            synchronized (this) {
                move(temporary, target);
                pending.put(path, entry);
            }
            return;
        }
        // The database decides first. A failed save therefore never looks saved until the next restart.
        commit(Map.of(path, entry), List.of(Files.readAllBytes(temporary)));
        move(temporary, target);
    }

    private synchronized void commit(Map<String, Entry> documents, List<byte[]> contents) throws IOException {
        pending.keySet().removeIf(path -> !Files.isRegularFile(root.resolve(path), NOFOLLOW_LINKS));
        var images = new LinkedHashMap<>(pending);
        if (images.isEmpty() && documents.isEmpty()) return;
        upload(images);
        var bodies = new LinkedHashMap<String, byte[]>();
        int index = 0;
        for (String path : documents.keySet()) bodies.put(path, contents.get(index++));
        write(connection -> {
            insert(connection, images, Map.of());
            insert(connection, documents, bodies);
        });
        files.putAll(images);
        files.putAll(documents);
        pending.clear();
    }

    private synchronized void remove(String path) throws IOException {
        pending.remove(path);
        if (!files.containsKey(path)) return;
        write(connection -> {
            try (var statement = connection.prepareStatement("DELETE FROM meyu_runtime.files WHERE path = ?")) {
                statement.setString(1, path);
                statement.executeUpdate();
            }
        });
        files.remove(path);
    }

    private interface Change { void run(Connection connection) throws SQLException, IOException; }

    private void write(Change change) throws IOException {
        if (pool == null || stale) throw DataMaintenance.generationConflict();
        try (var connection = pool.getConnection()) {
            connection.setAutoCommit(false);
            try {
                try (var claim = connection.prepareStatement("UPDATE meyu_runtime.state SET version = version + 1 WHERE id = 1 AND version = ?")) {
                    claim.setLong(1, version);
                    if (claim.executeUpdate() != 1) {
                        // Another server saved first, or the answer to our own last commit was lost.
                        stale = true;
                        LOG.warn("SUPABASE_CHANGED_ELSEWHERE version={}; reloading before the next change", version);
                        throw DataMaintenance.generationConflict();
                    }
                }
                change.run(connection);
                connection.commit();
                version++;
            } catch (SQLException | IOException | RuntimeException failure) {
                try { connection.rollback(); }
                catch (SQLException lost) { failure.addSuppressed(lost); }
                throw failure;
            }
        } catch (SQLException failure) {
            LOG.warn("Supabase did not save a change (sqlState={})", failure.getSQLState());
            throw new IOException("Supabase database unavailable");
        }
    }

    private void insert(Connection connection, Map<String, Entry> entries, Map<String, byte[]> bodies) throws SQLException, IOException {
        try (var statement = connection.prepareStatement("""
                INSERT INTO meyu_runtime.files (path, sha256, bytes, modified_at, content) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (path) DO UPDATE SET sha256 = EXCLUDED.sha256, bytes = EXCLUDED.bytes,
                    modified_at = EXCLUDED.modified_at, content = EXCLUDED.content
                """)) {
            int batched = 0;
            for (var item : entries.entrySet()) {
                String path = item.getKey();
                statement.setString(1, path);
                statement.setString(2, item.getValue().sha256());
                statement.setLong(3, item.getValue().bytes());
                statement.setTimestamp(4, Timestamp.from(item.getValue().modified()));
                statement.setBytes(5, !path.endsWith(".json") ? null
                    : bodies.containsKey(path) ? bodies.get(path) : Files.readAllBytes(root.resolve(path)));
                statement.addBatch();
                if (++batched % 100 == 0) statement.executeBatch();
            }
            statement.executeBatch();
        }
    }

    // ---- Images ----

    private void upload(Map<String, Entry> entries) throws IOException {
        if (pool == null) throw new IOException("Supabase is not connected");
        var wanted = new LinkedHashMap<String, Path>();
        entries.forEach((path, entry) -> {
            if (path.endsWith(".png") && !stored.contains(entry.sha256())) wanted.putIfAbsent(entry.sha256(), root.resolve(path));
        });
        var remaining = List.copyOf(wanted.entrySet());
        // Recording each group lets an interrupted restore continue instead of sending everything again.
        for (int from = 0; from < remaining.size(); from += 50) {
            var group = remaining.subList(from, Math.min(remaining.size(), from + 50));
            parallel(group.stream().<Callable<Void>>map(item -> () -> {
                objects.upload(item.getKey(), item.getValue());
                return null;
            }).toList());
            try (var connection = pool.getConnection(); var statement = connection.prepareStatement(
                    "INSERT INTO meyu_runtime.objects (sha256, bytes) VALUES (?, ?) ON CONFLICT DO NOTHING")) {
                for (var item : group) {
                    statement.setString(1, item.getKey());
                    statement.setLong(2, Files.size(item.getValue()));
                    statement.addBatch();
                }
                statement.executeBatch();
            } catch (SQLException failure) { throw new IOException("Supabase database unavailable"); }
            group.forEach(item -> stored.add(item.getKey()));
        }
    }

    private void fetchAll(List<String> paths) throws IOException {
        parallel(paths.stream().distinct().filter(path -> files.containsKey(path) && !Files.isRegularFile(root.resolve(path), NOFOLLOW_LINKS))
            .<Callable<Void>>map(path -> () -> { fetch(path); return null; }).toList());
    }

    private void fetch(String path) throws IOException {
        var entry = files.get(path);
        if (entry == null || !path.endsWith(".png")) return;
        Path target = root.resolve(path);
        synchronized (downloads[Math.floorMod(path.hashCode(), downloads.length)]) {
            if (Files.isRegularFile(target, NOFOLLOW_LINKS)) return;
            Files.createDirectories(target.getParent());
            Path temporary = work.resolve("supabase-" + UUID.randomUUID() + ".tmp");
            try {
                objects.download(entry.sha256(), entry.bytes(), temporary);
                place(temporary, target, entry);
            } finally { Files.deleteIfExists(temporary); }
        }
    }

    private void parallel(List<Callable<Void>> work) throws IOException {
        if (work.isEmpty()) return;
        try {
            IOException failed = null;
            for (var result : transfers.invokeAll(work)) {
                try { result.get(); }
                catch (ExecutionException failure) {
                    failed = failure.getCause() instanceof IOException io ? io : new IOException("Supabase transfer failed");
                }
            }
            if (failed != null) throw failed;
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
            throw new IOException("Supabase transfer interrupted");
        }
    }

    // ---- Files ----

    private String name(Path file) {
        return root.relativize(file.toAbsolutePath().normalize()).toString().replace(root.getFileSystem().getSeparator(), "/");
    }

    private static Entry describe(Path file) throws IOException {
        return new Entry(sha256(file), Files.size(file), Files.getLastModifiedTime(file).toInstant());
    }

    static String sha256(Path file) throws IOException {
        var digest = DataBackupService.digest("SHA-256");
        try (var input = Files.newInputStream(file, NOFOLLOW_LINKS)) {
            byte[] buffer = new byte[16 * 1024];
            for (int size; (size = input.read(buffer)) != -1; ) digest.update(buffer, 0, size);
        }
        return HexFormat.of().formatHex(digest.digest());
    }

    private static void place(Path temporary, Path target, Entry entry) throws IOException {
        Files.setLastModifiedTime(temporary, FileTime.from(entry.modified()));
        move(temporary, target);
    }

    private static void move(Path temporary, Path target) throws IOException {
        Files.move(temporary, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    }

    private boolean ownsDirectory() throws IOException {
        return Files.isRegularFile(marker, NOFOLLOW_LINKS) && Files.readString(marker).equals(config.storage().toString());
    }

    private void markDirectory() throws IOException {
        Files.createDirectories(work);
        Files.writeString(marker, config.storage().toString());
    }

    private Set<String> localFiles() throws IOException {
        var found = new HashSet<String>();
        for (String name : DataBackupArchive.ROOTS) {
            Path path = root.resolve(name);
            if (Files.isRegularFile(path, NOFOLLOW_LINKS)) found.add(name);
            if (!Files.isDirectory(path, NOFOLLOW_LINKS)) continue;
            var children = new ArrayList<Path>();
            try (var list = Files.list(path)) { list.forEach(children::add); }
            for (Path child : children) if (DataBackupArchive.allowed(name(child))) found.add(name(child));
        }
        return found;
    }
}
