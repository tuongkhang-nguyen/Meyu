package com.littleenglishquest;

import java.io.IOException;
import java.io.RandomAccessFile;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.LongConsumer;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Component
final class GoogleDriveBackupClient {
    private static final org.slf4j.Logger LOG = org.slf4j.LoggerFactory.getLogger(GoogleDriveBackupClient.class);
    private static final String FOLDER_NAME = "Meyu Backups";
    private static final String FOLDER_TYPE = "application/vnd.google-apps.folder";
    private static final String FOLDER_TAG = "backup-folder-v1";
    private static final String SYSTEM_FOLDER = "Meyu-auto-backup";
    private static final String SYSTEM_FOLDER_TAG = "deployment-folder-v1";
    private static final String SYSTEM_ARCHIVE_TAG = "deployment-archive-v1";
    private static final String SHUTDOWN_ARCHIVE_TAG = "shutdown-archive-v1";
    private static final String FOLDER_FIELDS = "id,name,mimeType,ownedByMe,shared,trashed,capabilities(canAddChildren),appProperties";
    private static final String FILE_FIELDS = "id,name,mimeType,ownedByMe,shared,trashed,parents,size,sha256Checksum,md5Checksum,appProperties";
    private static final int CHUNK = 1024 * 1024;
    private static final int ATTEMPTS = 4;
    private static final HttpRequest.BodyPublisher EMPTY = HttpRequest.BodyPublishers.noBody();

    static final class Failure extends RuntimeException {
        final String code;
        /** Drive may accept the same request later. A full Drive shares its code with rate limiting but is not temporary. */
        final boolean temporary;
        Failure(String code) { this(code, code.equals("CLOUD_BACKUP_NETWORK") || code.equals("CLOUD_BACKUP_TIMEOUT")); }
        Failure(String code, boolean temporary) { super(code); this.code = code; this.temporary = temporary; }
    }

    record Archive(UUID backupId, DataBackupService.CloudSnapshot snapshot, long size, String sha256, String md5) {}
    record Quota(Long limit, Long usage, Long usageInDrive, Long usageInDriveTrash, Long available) {}
    record Backup(String id, String name, String createdAt, long bytes, boolean verified) {}
    record DeploymentArchive(String fileId, String backupId, String createdAt, long bytes, String sha256,
                             String source, String target, String operation, String state) {}
    record ShutdownOwner(String lineage, String instance) {}
    record ShutdownArchive(String fileId, String backupId, Instant snapshotAt, long bytes, String sha256,
                           String commit, String service, ShutdownOwner owner, String operation, String state) {}
    enum BackupType { MANUAL, PRE_DEPLOY, GRACEFUL_SHUTDOWN }
    enum DeleteMode { TRASH, PERMANENT }
    private record Token(String access, Instant expires) {}

    private final JsonMapper json;
    private final Clock clock;
    private final HttpClient http;
    private final URI origin;
    private final URI tokenEndpoint;
    private final String clientId;
    private final String secret;
    private final String refresh;
    private final String configuredFolder;
    private Token cached;
    private String folder;
    private String pendingFolder;
    private String pendingSystemFolder;
    private final ThreadLocal<Long> shutdownDeadline = new ThreadLocal<>();
    @org.springframework.beans.factory.annotation.Value("${quest.backup.transfer-timeout}")
    private Duration transferTimeout = Duration.ofMinutes(20);

    @Autowired
    GoogleDriveBackupClient(JsonMapper json, Clock clock, Environment environment) {
        this(json, clock, HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build(),
            URI.create("https://www.googleapis.com"), URI.create("https://oauth2.googleapis.com/token"),
            environment.getProperty("GOOGLE_DRIVE_CLIENT_ID", ""), environment.getProperty("GOOGLE_DRIVE_CLIENT_SECRET", ""),
            environment.getProperty("GOOGLE_DRIVE_REFRESH_TOKEN", ""), environment.getProperty("GOOGLE_DRIVE_FOLDER_ID", ""));
    }

    GoogleDriveBackupClient(JsonMapper json, Clock clock, HttpClient http, URI origin, URI tokenEndpoint,
                            String clientId, String secret, String refresh, String configuredFolder) {
        this.json = json;
        this.clock = clock;
        this.http = http;
        this.origin = origin;
        this.tokenEndpoint = tokenEndpoint;
        this.clientId = clientId;
        this.secret = secret;
        this.refresh = refresh;
        this.configuredFolder = configuredFolder.strip();
    }

    boolean configured() { return !clientId.isBlank() && !secret.isBlank() && !refresh.isBlank(); }

    private synchronized String token() {
        if (!configured()) throw new Failure("CLOUD_BACKUP_NOT_CONFIGURED");
        if (cached != null && clock.instant().isBefore(cached.expires())) return cached.access();
        var form = "grant_type=refresh_token&client_id=" + encode(clientId) + "&client_secret=" + encode(secret)
            + "&refresh_token=" + encode(refresh);
        var result = retry(() -> send(builder(tokenEndpoint).header("Content-Type", "application/x-www-form-urlencoded")
            .POST(HttpRequest.BodyPublishers.ofString(form)).build()));
        if (result.statusCode() == 400 || result.statusCode() == 401) throw new Failure("CLOUD_BACKUP_AUTH");
        var data = read(requireSuccess(result));
        String access = data.path("access_token").asText("");
        long seconds = data.path("expires_in").asLong();
        if (access.isBlank() || seconds <= 0 || seconds > 86_400) throw new Failure("CLOUD_BACKUP_RESPONSE");
        cached = new Token(access, clock.instant().plusSeconds(Math.max(0, seconds - 60)));
        return access;
    }

    synchronized String checkFolder() {
        String id = configuredFolder.isEmpty() ? folder : configuredFolder;
        if (id != null) {
            var result = metadata(id, FOLDER_FIELDS);
            if (result != null) return validateFolder(result, id, configuredFolder.isEmpty());
            if (!configuredFolder.isEmpty()) throw new Failure("CLOUD_BACKUP_FOLDER");
            folder = null;
        }
        String query = "trashed = false and 'me' in owners and mimeType = '" + FOLDER_TYPE
            + "' and appProperties has { key='meyuResource' and value='" + FOLDER_TAG + "' }";
        var matches = read(requireSuccess(call("GET", api("/drive/v3/files?spaces=drive&pageSize=2&q=" + encode(query)
            + "&fields=" + encode("nextPageToken,incompleteSearch,files(" + FOLDER_FIELDS + ")")), EMPTY, Map.of())));
        var files = matches.path("files");
        if (!files.isArray() || files.size() > 1 || matches.path("incompleteSearch").asBoolean() ||
            !matches.path("nextPageToken").asText("").isEmpty()) throw new Failure("CLOUD_BACKUP_FOLDER");
        if (files.size() == 1) return folder = validateFolder(files.get(0), files.get(0).path("id").asText(""), true);
        if (pendingFolder == null) pendingFolder = generateId();
        id = pendingFolder;
        var result = call("POST", api("/drive/v3/files?fields=" + encode(FOLDER_FIELDS)),
            body(Map.of("id", id, "name", FOLDER_NAME, "mimeType", FOLDER_TYPE, "appProperties", Map.of("meyuResource", FOLDER_TAG))),
            Map.of("Content-Type", "application/json"));
        folder = validateFolder(result.statusCode() == 409 ? metadata(id, FOLDER_FIELDS) : read(requireSuccess(result)), id, true);
        pendingFolder = null;
        return folder;
    }

    private static String validateFolder(JsonNode value, String id, boolean managed) {
        if (value == null || !validId(id) || !id.equals(value.path("id").asText()) ||
            !FOLDER_NAME.equals(value.path("name").asText()) || !FOLDER_TYPE.equals(value.path("mimeType").asText()) ||
            !privateFile(value) || !value.path("capabilities").path("canAddChildren").asBoolean() ||
            managed && !FOLDER_TAG.equals(value.path("appProperties").path("meyuResource").asText()))
            throw new Failure("CLOUD_BACKUP_FOLDER");
        return id;
    }

    private static boolean privateFile(JsonNode value) {
        return value.path("ownedByMe").asBoolean() && !value.path("shared").asBoolean(true) && !value.path("trashed").asBoolean(true);
    }

    synchronized String systemFolder(boolean create) {
        String root = read(requireSuccess(call("GET", api("/drive/v3/files/root?fields=id"), EMPTY, Map.of())))
            .path("id").asText("");
        if (!validId(root)) throw new Failure("CLOUD_BACKUP_FOLDER");
        String fields = FOLDER_FIELDS + ",parents";
        String query = "trashed = false and 'me' in owners and '" + root + "' in parents and mimeType = '" + FOLDER_TYPE
            + "' and appProperties has { key='meyuResource' and value='" + SYSTEM_FOLDER_TAG + "' }";
        var listed = read(requireSuccess(call("GET", api("/drive/v3/files?spaces=drive&pageSize=2&q=" + encode(query)
            + "&fields=" + encode("nextPageToken,incompleteSearch,files(" + fields + ")")), EMPTY, Map.of())));
        var matches = listed.path("files");
        if (!matches.isArray() || matches.size() > 1 || listed.path("incompleteSearch").asBoolean()
            || !listed.path("nextPageToken").asText("").isEmpty()) throw new Failure("CLOUD_BACKUP_FOLDER");
        if (matches.size() == 1) return systemFolderId(matches.get(0), root);
        if (!create) return null;
        if (pendingSystemFolder == null) pendingSystemFolder = generateId();
        String id = pendingSystemFolder;
        var response = call("POST", api("/drive/v3/files?fields=" + encode(fields)),
            body(Map.of("id", id, "name", SYSTEM_FOLDER, "mimeType", FOLDER_TYPE, "parents", List.of(root),
                "appProperties", Map.of("meyuResource", SYSTEM_FOLDER_TAG))), Map.of("Content-Type", "application/json"));
        var value = response.statusCode() == 409 ? metadata(id, fields) : read(requireSuccess(response));
        if (value == null || !id.equals(value.path("id").asText())) throw new Failure("CLOUD_BACKUP_FOLDER");
        String result = systemFolderId(value, root);
        pendingSystemFolder = null;
        return result;
    }

    private static String systemFolderId(JsonNode value, String root) {
        String id = value.path("id").asText("");
        if (!validId(id) || !privateFile(value) || !SYSTEM_FOLDER.equals(value.path("name").asText())
            || !FOLDER_TYPE.equals(value.path("mimeType").asText()) || !root.equals(value.path("parents").path(0).asText())
            || value.path("parents").size() != 1 || !value.path("capabilities").path("canAddChildren").asBoolean()
            || !SYSTEM_FOLDER_TAG.equals(value.path("appProperties").path("meyuResource").asText()))
            throw new Failure("CLOUD_BACKUP_FOLDER");
        return id;
    }

    String upload(Archive archive, String parent, LongConsumer progress, Runnable verifying) throws IOException {
        return upload(archive, parent, progress, verifying, Map.of());
    }

    String upload(Archive archive, String parent, LongConsumer progress, Runnable verifying,
                  Map<String, String> deployment) throws IOException {
        String id = generateId();
        var manifest = archive.snapshot().manifest();
        var properties = new java.util.HashMap<>(Map.of("meyuResource", "backup-archive-v1", "backupId", archive.backupId().toString(),
            "snapshotAt", manifest.createdAt().toString(), "appVersion", manifest.applicationVersion(),
            "formatVersion", Integer.toString(manifest.formatVersion()), "archiveSha256", archive.sha256(),
            "archiveSize", Long.toString(archive.size()), "archiveMd5", archive.md5()));
        properties.put("backupType", BackupType.MANUAL.name());
        properties.putAll(deployment);
        var data = body(Map.of("id", id, "name", archive.snapshot().filename(), "mimeType", "application/zip",
            "parents", List.of(parent), "appProperties", properties));
        var init = api("/upload/drive/v3/files?uploadType=resumable");
        var headers = Map.of("Content-Type", "application/json", "X-Upload-Content-Type", "application/zip",
            "X-Upload-Content-Length", Long.toString(archive.size()));
        try {
            stream(archive, init, data, headers, progress);
        } catch (Failure uncertain) {
            if (!retryable(uncertain)) throw uncertain;
            // A final response can be lost even when Drive has committed this file ID.
            verifying.run();
            verify(id, parent, archive, uncertain);
            return id;
        }
        verifying.run();
        verify(id, parent, archive, null);
        return id;
    }

    Quota quota() {
        var data = read(requireSuccess(call("GET", api("/drive/v3/about?fields=storageQuota"), EMPTY, Map.of()))).path("storageQuota");
        Long limit = nonnegative(data, "limit");
        Long usage = nonnegative(data, "usage");
        return new Quota(limit, usage, nonnegative(data, "usageInDrive"), nonnegative(data, "usageInDriveTrash"),
            limit == null || usage == null ? null : Math.max(0L, limit - usage));
    }

    private static Long nonnegative(JsonNode data, String field) {
        long value = data.path(field).asLong(-1);
        return value < 0 ? null : value;
    }

    DeleteMode retentionMode(String parent) {
        var value = metadata(parent, FOLDER_FIELDS);
        validateFolder(value, parent, configuredFolder.isEmpty());
        return "PERMANENT".equals(value.path("appProperties").path("meyuRetentionMode").asText()) ? DeleteMode.PERMANENT : DeleteMode.TRASH;
    }

    void saveRetentionMode(String parent, DeleteMode mode) {
        validateFolder(metadata(parent, FOLDER_FIELDS), parent, configuredFolder.isEmpty());
        requireSuccess(call("PATCH", api("/drive/v3/files/" + parent),
            body(Map.of("appProperties", Map.of("meyuRetentionMode", mode.name()))), Map.of("Content-Type", "application/json")));
    }

    List<Backup> history(String parent) {
        return listArchives(parent, "backup-archive-v1").stream().map(item -> managedBackup(item, parent))
            .filter(java.util.Objects::nonNull).sorted(java.util.Comparator
                .comparing((Backup item) -> Instant.parse(item.createdAt())).reversed().thenComparing(Backup::id)).toList();
    }

    private List<JsonNode> listArchives(String parent, String tag) {
        if (!validId(parent)) throw new Failure("CLOUD_BACKUP_FOLDER");
        String query = "'" + parent + "' in parents and trashed = false and mimeType = 'application/zip'"
            + " and appProperties has { key='meyuResource' and value='" + tag + "' }";
        String endpoint = "/drive/v3/files?spaces=drive&pageSize=100&q=" + encode(query)
            + "&fields=" + encode("nextPageToken,incompleteSearch,files(" + FILE_FIELDS + ",createdTime)");
        var found = new java.util.LinkedHashMap<String, JsonNode>();
        String token = "";
        for (int page = 0; page < 100; page++) {
            var result = read(requireSuccess(call("GET", api(endpoint + (token.isEmpty() ? "" : "&pageToken=" + encode(token))), EMPTY, Map.of())));
            if (result.path("incompleteSearch").asBoolean() || !result.path("files").isArray()) throw new Failure("CLOUD_BACKUP_RESPONSE");
            for (var item : result.path("files")) found.put(item.path("id").asText(), item);
            token = result.path("nextPageToken").asText("");
            if (token.isEmpty()) return List.copyOf(found.values());
        }
        throw new Failure("CLOUD_BACKUP_RESPONSE");
    }

    private static Backup managedBackup(JsonNode item, String parent) {
        return managedBackup(item, parent, "backup-archive-v1");
    }

    private static Backup managedBackup(JsonNode item, String parent, String tag) {
        if (item == null || !privateFile(item) || !"application/zip".equals(item.path("mimeType").asText())
            || !parent.equals(item.path("parents").path(0).asText())) return null;
        var props = item.path("appProperties");
        String id = item.path("id").asText("");
        String name = item.path("name").asText("");
        long size = item.path("size").asLong(-1);
        if (!validId(id) || !name.matches("Meyu-Backup-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}\\.zip") || size <= 0
            || !tag.equals(props.path("meyuResource").asText())
            || !"1".equals(props.path("formatVersion").asText()) || props.path("archiveSize").asLong(-1) != size) return null;
        Instant created;
        try {
            UUID.fromString(props.path("backupId").asText());
            created = Instant.parse(item.path("createdTime").asText(props.path("snapshotAt").asText()));
        } catch (IllegalArgumentException | java.time.format.DateTimeParseException invalid) { return null; }
        String sha = item.path("sha256Checksum").asText("");
        String md5 = item.path("md5Checksum").asText("");
        boolean verified = sha.isEmpty() ? md5.matches("[a-fA-F0-9]{32}") && md5.equalsIgnoreCase(props.path("archiveMd5").asText())
            : sha.matches("[a-fA-F0-9]{64}") && sha.equalsIgnoreCase(props.path("archiveSha256").asText());
        return new Backup(id, name, created.toString(), size, verified);
    }

    DeploymentArchive uploadDeployment(Archive archive, String parent, String source, String target) throws IOException {
        String id = upload(archive, parent, ignored -> {}, () -> {}, Map.of("meyuResource", SYSTEM_ARCHIVE_TAG,
            "backupType", BackupType.PRE_DEPLOY.name(), "sourceCommit", source, "targetCommit", target,
            "operationId", target, "deploymentState", "UPLOADING"));
        var item = deploymentArchive(metadata(id, FILE_FIELDS + ",createdTime"), parent);
        if (item == null || !item.operation().equals(target) || !item.state().equals("UPLOADING"))
            throw new Failure("CLOUD_BACKUP_INTEGRITY");
        return item;
    }

    /** Safe to repeat: an earlier READY update may have reached Drive although its response was lost. */
    DeploymentArchive publishDeployment(String parent, DeploymentArchive item) {
        var ready = new DeploymentArchive(item.fileId(), item.backupId(), item.createdAt(), item.bytes(), item.sha256(),
            item.source(), item.target(), item.operation(), "READY");
        if (ready.equals(deploymentArchive(metadata(item.fileId(), FILE_FIELDS + ",createdTime"), parent))) return ready;
        return markDeployment(parent, item, "READY");
    }

    List<DeploymentArchive> deploymentHistory(String parent) {
        return listArchives(parent, SYSTEM_ARCHIVE_TAG).stream().map(item -> deploymentArchive(item, parent))
            .filter(java.util.Objects::nonNull).sorted(java.util.Comparator
                .comparing((DeploymentArchive item) -> Instant.parse(item.createdAt())).reversed()
                .thenComparing(DeploymentArchive::fileId)).toList();
    }

    private static DeploymentArchive deploymentArchive(JsonNode value, String parent) {
        var backup = managedBackup(value, parent, SYSTEM_ARCHIVE_TAG);
        if (backup == null || !backup.verified() || value.path("parents").size() != 1) return null;
        var props = value.path("appProperties");
        if (!BackupType.PRE_DEPLOY.name().equals(props.path("backupType").asText(BackupType.PRE_DEPLOY.name()))) return null;
        String source = props.path("sourceCommit").asText();
        String target = props.path("targetCommit").asText();
        String operation = props.path("operationId").asText();
        String state = props.path("deploymentState").asText();
        String checksum = props.path("archiveSha256").asText();
        if (!gitSha(source) || !gitSha(target) || !target.equals(operation) || !checksum.matches("[a-f0-9]{64}")
            || !java.util.Set.of("UPLOADING", "READY", "RECOVERED", "ABORTED").contains(state)) return null;
        return new DeploymentArchive(backup.id(), props.path("backupId").asText(), backup.createdAt(), backup.bytes(),
            checksum, source, target, operation, state);
    }

    static boolean gitSha(String value) { return value != null && value.matches("[a-f0-9]{40}"); }

    DeploymentArchive markDeployment(String parent, DeploymentArchive previous, String state) {
        if (!previous.equals(deploymentArchive(metadata(previous.fileId(), FILE_FIELDS + ",createdTime"), parent)))
            throw new Failure("CLOUD_BACKUP_INTEGRITY");
        var response = call("PATCH", api("/drive/v3/files/" + previous.fileId() + "?fields=" + encode(FILE_FIELDS + ",createdTime")),
            body(Map.of("appProperties", Map.of("deploymentState", state))), Map.of("Content-Type", "application/json"));
        var updated = deploymentArchive(read(requireSuccess(response)), parent);
        if (updated == null || !updated.fileId().equals(previous.fileId()) || !updated.operation().equals(previous.operation())
            || !updated.sha256().equals(previous.sha256()) || !updated.state().equals(state)) throw new Failure("CLOUD_BACKUP_INTEGRITY");
        return updated;
    }

    void deleteDeployment(String parent, DeploymentArchive candidate, DeploymentArchive preserved) {
        if (candidate.fileId().equals(preserved.fileId()) || !parent.equals(systemFolder(false))
            || !preserved.equals(deploymentArchive(metadata(preserved.fileId(), FILE_FIELDS + ",createdTime"), parent))
            || !candidate.equals(deploymentArchive(metadata(candidate.fileId(), FILE_FIELDS + ",createdTime"), parent))
            || !java.util.Set.of("ABORTED", "RECOVERED").contains(candidate.state())) throw new Failure("CLOUD_BACKUP_DELETE_TARGET");
        requireSuccess(authorized("DELETE", api("/drive/v3/files/" + candidate.fileId()), EMPTY, Map.of()));
    }

    private static String shutdownFenceKey(String service) {
        return "shutdown-" + java.util.HexFormat.of().formatHex(DataBackupService.digest("SHA-256")
            .digest(service.getBytes(StandardCharsets.UTF_8))).substring(0, 24);
    }

    ShutdownOwner shutdownOwner(String parent, String service) {
        var folder = metadata(parent, FOLDER_FIELDS);
        if (folder == null || !privateFile(folder) || !parent.equals(folder.path("id").asText())
            || !SYSTEM_FOLDER.equals(folder.path("name").asText()) || !FOLDER_TYPE.equals(folder.path("mimeType").asText())
            || !SYSTEM_FOLDER_TAG.equals(folder.path("appProperties").path("meyuResource").asText()))
            throw new Failure("CLOUD_BACKUP_FOLDER");
        String raw = folder.path("appProperties").path(shutdownFenceKey(service)).asText("");
        if (raw.isEmpty()) return null;
        String[] parts = raw.split("/", -1);
        if (parts.length != 2 || !validLineage(parts[0]) || !uuid(parts[1])) throw new Failure("CLOUD_BACKUP_INTEGRITY");
        return new ShutdownOwner(parts[0], parts[1]);
    }

    void claimShutdownOwner(String parent, String service, ShutdownOwner expected, ShutdownOwner next) {
        if (!java.util.Objects.equals(expected, shutdownOwner(parent, service))) throw new Failure("SHUTDOWN_OWNER_CHANGED");
        requireSuccess(call("PATCH", api("/drive/v3/files/" + parent),
            body(Map.of("appProperties", Map.of(shutdownFenceKey(service), next.lineage() + "/" + next.instance()))),
            Map.of("Content-Type", "application/json")));
        if (!next.equals(shutdownOwner(parent, service))) throw new Failure("SHUTDOWN_OWNER_CHANGED");
    }

    private static boolean uuid(String value) { return value.matches("[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"); }
    private static boolean validLineage(String value) { return uuid(value) || gitSha(value); }

    ShutdownArchive uploadShutdown(Archive archive, String parent, String service, String commit,
                                   ShutdownOwner owner, String operation, Runnable uploadStarted) throws IOException {
        uploadStarted.run();
        String id = upload(archive, parent, ignored -> {}, () -> {}, Map.of("meyuResource", SHUTDOWN_ARCHIVE_TAG,
            "backupType", BackupType.GRACEFUL_SHUTDOWN.name(), "sourceCommit", commit, "sourceInstance", owner.instance(),
            "lineage", owner.lineage(), "renderService", service, "operationId", operation, "shutdownState", "UPLOADING"));
        var item = shutdownArchive(metadata(id, FILE_FIELDS), parent);
        if (item == null || !item.operation().equals(operation) || !item.owner().equals(owner)
            || !item.commit().equals(commit) || !item.service().equals(service)
            || !item.backupId().equals(archive.backupId().toString()) || !item.state().equals("UPLOADING"))
            throw new Failure("CLOUD_BACKUP_INTEGRITY");
        return item;
    }

    ShutdownArchive publishShutdown(String parent, ShutdownArchive item) {
        if (!item.owner().equals(shutdownOwner(parent, item.service()))
            || !item.equals(shutdownArchive(metadata(item.fileId(), FILE_FIELDS), parent)))
            throw new Failure("CLOUD_BACKUP_INTEGRITY");
        var response = call("PATCH", api("/drive/v3/files/" + item.fileId() + "?fields=" + encode(FILE_FIELDS)),
            body(Map.of("appProperties", Map.of("shutdownState", "READY"))), Map.of("Content-Type", "application/json"));
        var verified = shutdownArchive(read(requireSuccess(response)), parent);
        var expected = new ShutdownArchive(item.fileId(), item.backupId(), item.snapshotAt(), item.bytes(), item.sha256(),
            item.commit(), item.service(), item.owner(), item.operation(), "READY");
        if (!expected.equals(verified)) throw new Failure("CLOUD_BACKUP_INTEGRITY");
        return verified;
    }

    List<ShutdownArchive> shutdownHistory(String parent, String service) {
        return listArchives(parent, SHUTDOWN_ARCHIVE_TAG).stream().map(item -> shutdownArchive(item, parent))
            .filter(item -> item != null && item.service().equals(service) && item.state().equals("READY"))
            .sorted(java.util.Comparator.comparing(ShutdownArchive::snapshotAt).reversed()
                .thenComparing(ShutdownArchive::fileId)).toList();
    }

    private static ShutdownArchive shutdownArchive(JsonNode value, String parent) {
        var backup = managedBackup(value, parent, SHUTDOWN_ARCHIVE_TAG);
        if (backup == null || !backup.verified() || value.path("parents").size() != 1) return null;
        var props = value.path("appProperties");
        String service = props.path("renderService").asText();
        String commit = props.path("sourceCommit").asText();
        String instance = props.path("sourceInstance").asText();
        String lineage = props.path("lineage").asText();
        String operation = props.path("operationId").asText();
        String state = props.path("shutdownState").asText();
        String checksum = props.path("archiveSha256").asText();
        if (!BackupType.GRACEFUL_SHUTDOWN.name().equals(props.path("backupType").asText())
            || !validId(service) || !gitSha(commit) || !uuid(instance) || !validLineage(lineage) || !uuid(operation)
            || !checksum.matches("[a-f0-9]{64}") || !("UPLOADING".equals(state) || "READY".equals(state))) return null;
        try {
            return new ShutdownArchive(backup.id(), props.path("backupId").asText(), Instant.parse(props.path("snapshotAt").asText()),
                backup.bytes(), checksum, commit, service, new ShutdownOwner(lineage, instance), operation, state);
        } catch (java.time.format.DateTimeParseException invalid) { return null; }
    }

    void deleteShutdown(String parent, ShutdownArchive candidate, ShutdownArchive preserved) {
        if (candidate.fileId().equals(preserved.fileId()) || !candidate.service().equals(preserved.service())
            || candidate.owner().equals(shutdownOwner(parent, candidate.service()))
            || !candidate.equals(shutdownArchive(metadata(candidate.fileId(), FILE_FIELDS), parent))
            || !preserved.equals(shutdownArchive(metadata(preserved.fileId(), FILE_FIELDS), parent)))
            throw new Failure("CLOUD_BACKUP_DELETE_TARGET");
        requireSuccess(authorized("DELETE", api("/drive/v3/files/" + candidate.fileId()), EMPTY, Map.of()));
    }

    void downloadDeployment(DeploymentArchive item, java.nio.file.Path file, Duration timeout) throws IOException {
        downloadArchive(item.fileId(), item.bytes(), item.sha256(), file, timeout);
    }

    void downloadShutdown(ShutdownArchive item, java.nio.file.Path file, Duration timeout) throws IOException {
        downloadArchive(item.fileId(), item.bytes(), item.sha256(), file, timeout);
    }

    void downloadBackup(String parent, Backup item, java.nio.file.Path file, Duration timeout) throws IOException {
        var value = metadata(item.id(), FILE_FIELDS + ",createdTime");
        String sha256 = value.path("appProperties").path("archiveSha256").asText();
        if (!item.verified() || !item.equals(managedBackup(value, parent)) || !sha256.matches("[a-f0-9]{64}"))
            throw new Failure("CLOUD_BACKUP_INTEGRITY");
        downloadArchive(item.id(), item.bytes(), sha256, file, timeout);
    }

    private void downloadArchive(String fileId, long bytes, String sha256, java.nio.file.Path file, Duration timeout) throws IOException {
        // The file subscriber only receives bounded buffers and enforces the expected size before handing them to disk.
        long deadline = System.nanoTime() + (timeout.compareTo(transferTimeout) < 0 ? timeout : transferTimeout).toNanos();
        for (int attempt = 1; attempt <= 2; attempt++) {
            var digest = DataBackupService.digest("SHA-256");
            var copied = new java.util.concurrent.atomic.AtomicLong();
            long remaining = deadline - System.nanoTime();
            if (remaining <= 0) throw new Failure("CLOUD_BACKUP_TIMEOUT");
            var request = builder(api("/drive/v3/files/" + fileId + "?alt=media")).timeout(Duration.ofNanos(remaining))
                .header("Authorization", "Bearer " + token()).GET().build();
            var pending = http.sendAsync(request, response -> {
                if (response.statusCode() != 200) return HttpResponse.BodySubscribers.replacing(file);
                var target = HttpResponse.BodySubscribers.ofFile(file, java.nio.file.StandardOpenOption.CREATE,
                    java.nio.file.StandardOpenOption.TRUNCATE_EXISTING, java.nio.file.StandardOpenOption.WRITE);
                return new HttpResponse.BodySubscriber<java.nio.file.Path>() {
                    private java.util.concurrent.Flow.Subscription subscription;
                    @Override public java.util.concurrent.CompletionStage<java.nio.file.Path> getBody() { return target.getBody(); }
                    @Override public void onSubscribe(java.util.concurrent.Flow.Subscription next) {
                        subscription = next;
                        target.onSubscribe(next);
                    }
                    @Override public void onNext(List<java.nio.ByteBuffer> buffers) {
                        for (var buffer : buffers) {
                            if (copied.addAndGet(buffer.remaining()) > bytes) {
                                subscription.cancel();
                                target.onError(new Failure("CLOUD_BACKUP_INTEGRITY"));
                                return;
                            }
                            digest.update(buffer.asReadOnlyBuffer());
                        }
                        target.onNext(buffers);
                    }
                    @Override public void onError(Throwable failure) { target.onError(failure); }
                    @Override public void onComplete() { target.onComplete(); }
                };
            });
            try {
                int status = pending.get(remaining, TimeUnit.NANOSECONDS).statusCode();
                if (status == 401) {
                    synchronized (this) { cached = null; }
                    if (attempt == 1) continue;
                    throw new Failure("CLOUD_BACKUP_AUTH");
                }
                if (status == 429 || status >= 500) {
                    if (attempt == 1) { waitBeforeRetry(attempt); continue; }
                }
                if (status != 200) {
                    LOG.warn("Google Drive rejected a request (call=download method=GET status={})", status);
                    throw new Failure("CLOUD_BACKUP_REMOTE", status == 429 || status >= 500);
                }
                if (copied.get() != bytes || !sha256.equals(java.util.HexFormat.of().formatHex(digest.digest())))
                    throw new Failure("CLOUD_BACKUP_INTEGRITY");
                return;
            } catch (TimeoutException failure) {
                throw new Failure("CLOUD_BACKUP_TIMEOUT");
            } catch (ExecutionException failure) {
                if (failure.getCause() instanceof Failure invalid) throw invalid;
                if (attempt == 2) throw new Failure("CLOUD_BACKUP_NETWORK");
            } catch (InterruptedException failure) {
                Thread.currentThread().interrupt();
                throw new Failure("CLOUD_BACKUP_INTERRUPTED");
            } finally {
                if (!pending.isDone()) pending.cancel(true);
            }
        }
    }

    void deleteBackup(String parent, String id, DeleteMode mode) {
        validateFolder(metadata(parent, FOLDER_FIELDS), parent, configuredFolder.isEmpty());
        if (id == null || !validId(id) || id.equals(parent)) throw new Failure("CLOUD_BACKUP_DELETE_TARGET");
        var candidates = history(parent);
        if (candidates.stream().noneMatch(item -> item.id().equals(id))) throw new Failure("CLOUD_BACKUP_DELETE_TARGET");
        boolean hasVerifiedCopy = candidates.stream().filter(item -> item.verified() && !item.id().equals(id)).anyMatch(item -> {
            var copy = managedBackup(metadata(item.id(), FILE_FIELDS + ",createdTime"), parent);
            return copy != null && copy.verified() && copy.id().equals(item.id());
        });
        if (!hasVerifiedCopy) throw new Failure("CLOUD_BACKUP_LAST");
        var target = managedBackup(metadata(id, FILE_FIELDS + ",createdTime"), parent);
        if (target == null || !target.id().equals(id)) throw new Failure("CLOUD_BACKUP_DELETE_TARGET");
        URI uri = api("/drive/v3/files/" + id);
        var response = mode == DeleteMode.PERMANENT
            ? authorized("DELETE", uri, EMPTY, Map.of())
            : authorized("PATCH", api("/drive/v3/files/" + id + "?fields=id,trashed"),
                body(Map.of("trashed", true)), Map.of("Content-Type", "application/json"));
        requireSuccess(response);
        if (mode == DeleteMode.TRASH) {
            var result = read(response);
            if (!id.equals(result.path("id").asText()) || !result.path("trashed").asBoolean())
                throw new Failure("CLOUD_BACKUP_DELETE_TARGET");
        }
    }

    private void stream(Archive archive, URI init, HttpRequest.BodyPublisher data, Map<String, String> headers,
                        LongConsumer progress) throws IOException {
        long deadline = System.nanoTime() + transferTimeout.toNanos();
        var initialized = call("POST", init, data, headers);
        if (initialized.statusCode() == 409) return;
        URI session = sessionUri(requireSuccess(initialized));
        try (var file = new RandomAccessFile(archive.snapshot().path().toFile(), "r")) {
            long offset = 0;
            int failures = 0;
            var buffer = new byte[CHUNK];
            while (offset < archive.size()) {
                if (System.nanoTime() >= deadline) throw new Failure("CLOUD_BACKUP_TIMEOUT");
                file.seek(offset);
                int count = (int) Math.min(buffer.length, archive.size() - offset);
                file.readFully(buffer, 0, count);
                HttpResponse<byte[]> response;
                try {
                    response = authorized("PUT", session, HttpRequest.BodyPublishers.ofByteArray(buffer, 0, count),
                        Map.of("Content-Type", "application/zip",
                            "Content-Range", "bytes " + offset + "-" + (offset + count - 1) + "/" + archive.size()));
                    if (temporary(response)) throw rejection(response);
                } catch (Failure failure) {
                    if (!retryable(failure) || ++failures >= ATTEMPTS) throw failure;
                    waitBeforeRetry(failures);
                    response = call("PUT", session, EMPTY, Map.of("Content-Range", "bytes */" + archive.size()));
                }
                if (success(response) || response.statusCode() == 409) return;
                if (response.statusCode() == 404 || response.statusCode() == 410) {
                    if (++failures >= ATTEMPTS) throw new Failure("CLOUD_BACKUP_NETWORK");
                    waitBeforeRetry(failures);
                    var resumed = call("POST", init, data, headers);
                    if (resumed.statusCode() == 409) return;
                    session = sessionUri(requireSuccess(resumed));
                    offset = 0;
                    progress.accept(offset);
                    continue;
                }
                if (response.statusCode() != 308) throw rejection(response);
                long next = acknowledged(response, archive.size());
                if (next <= offset) {
                    if (++failures >= ATTEMPTS) throw new Failure("CLOUD_BACKUP_NETWORK");
                    waitBeforeRetry(failures);
                } else {
                    failures = 0;
                    offset = next;
                    progress.accept(offset);
                }
            }
        }
    }

    private void verify(String id, String parent, Archive archive, Failure uncertain) {
        JsonNode remote = null;
        for (int attempt = 1; attempt <= ATTEMPTS; attempt++) {
            remote = metadata(id, FILE_FIELDS);
            if (remote != null && (!remote.path("sha256Checksum").asText("").isEmpty() ||
                    !remote.path("md5Checksum").asText("").isEmpty())) break;
            if (attempt < ATTEMPTS) waitBeforeRetry(attempt);
        }
        if (remote == null && uncertain != null) throw uncertain;
        if (remote == null || !id.equals(remote.path("id").asText()) || !privateFile(remote) ||
            !"application/zip".equals(remote.path("mimeType").asText()) ||
            !parent.equals(remote.path("parents").path(0).asText()) ||
            !archive.snapshot().filename().equals(remote.path("name").asText()) ||
            !archive.backupId().toString().equals(remote.path("appProperties").path("backupId").asText()) ||
            remote.path("size").asLong(-1) != archive.size()) throw new Failure("CLOUD_BACKUP_INTEGRITY");
        String sha = remote.path("sha256Checksum").asText("");
        if (sha.isEmpty() ? !archive.md5().equalsIgnoreCase(remote.path("md5Checksum").asText(""))
                          : !archive.sha256().equalsIgnoreCase(sha)) throw new Failure("CLOUD_BACKUP_INTEGRITY");
    }

    private static long acknowledged(HttpResponse<byte[]> result, long size) {
        String range = result.headers().firstValue("Range").orElse("");
        if (range.isEmpty()) return 0;
        if (!range.matches("bytes=0-[0-9]{1,12}")) throw new Failure("CLOUD_BACKUP_RESPONSE");
        long offset = Long.parseLong(range.substring(8)) + 1;
        if (offset > size) throw new Failure("CLOUD_BACKUP_RESPONSE");
        return offset;
    }

    private URI sessionUri(HttpResponse<byte[]> response) {
        try {
            URI uri = URI.create(response.headers().firstValue("Location").orElse(""));
            if (!origin.getScheme().equalsIgnoreCase(uri.getScheme()) || !origin.getAuthority().equalsIgnoreCase(uri.getAuthority()) ||
                uri.getUserInfo() != null || !"/upload/drive/v3/files".equals(uri.getPath())) throw new Failure("CLOUD_BACKUP_RESPONSE");
            return uri;
        } catch (IllegalArgumentException failure) { throw new Failure("CLOUD_BACKUP_RESPONSE"); }
    }

    private JsonNode metadata(String id, String fields) {
        if (!validId(id)) throw new Failure("CLOUD_BACKUP_FOLDER");
        var response = call("GET", api("/drive/v3/files/" + id + "?fields=" + encode(fields)), EMPTY, Map.of());
        return response.statusCode() == 404 ? null : read(requireSuccess(response));
    }

    private String generateId() {
        var result = call("GET", api("/drive/v3/files/generateIds?count=1&space=drive&type=files"), EMPTY, Map.of());
        var id = read(requireSuccess(result)).path("ids").path(0).asText("");
        if (!validId(id)) throw new Failure("CLOUD_BACKUP_RESPONSE");
        return id;
    }

    private static boolean validId(String id) { return id.matches("[A-Za-z0-9_-]{1,160}"); }
    private HttpRequest.BodyPublisher body(Map<?, ?> data) { return HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(data)); }
    private URI api(String path) { return origin.resolve(path); }
    private static String encode(String value) { return URLEncoder.encode(value, StandardCharsets.UTF_8); }
    private static HttpRequest.Builder builder(URI uri) { return HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(45)); }

    private HttpResponse<byte[]> call(String method, URI uri, HttpRequest.BodyPublisher body, Map<String, String> headers) {
        return retry(() -> authorized(method, uri, body, headers));
    }

    private HttpResponse<byte[]> authorized(String method, URI uri, HttpRequest.BodyPublisher body, Map<String, String> headers) {
        String access = token();
        var response = authenticated(method, uri, body, headers, access);
        if (response.statusCode() != 401) return response;
        synchronized (this) {
            if (cached != null && cached.access().equals(access)) cached = null;
        }
        return authenticated(method, uri, body, headers, token());
    }

    private HttpResponse<byte[]> authenticated(String method, URI uri, HttpRequest.BodyPublisher body,
                                                Map<String, String> headers, String access) {
        var request = builder(uri).header("Authorization", "Bearer " + access).method(method, body);
        headers.forEach(request::header);
        return send(request.build());
    }

    private HttpResponse<byte[]> send(HttpRequest request) {
        long remaining = remaining(Duration.ofSeconds(45).toNanos());
        var pending = http.sendAsync(request, HttpResponse.BodyHandlers.ofByteArray());
        try {
            return pending.get(remaining, TimeUnit.NANOSECONDS);
        } catch (TimeoutException failure) {
            throw new Failure("CLOUD_BACKUP_TIMEOUT");
        } catch (ExecutionException failure) {
            throw new Failure(failure.getCause() instanceof java.net.http.HttpTimeoutException
                ? "CLOUD_BACKUP_TIMEOUT" : "CLOUD_BACKUP_NETWORK");
        } catch (InterruptedException failure) {
            Thread.currentThread().interrupt();
            throw new Failure("CLOUD_BACKUP_INTERRUPTED");
        } finally {
            if (!pending.isDone()) pending.cancel(true);
        }
    }

    private HttpResponse<byte[]> retry(Supplier<HttpResponse<byte[]>> request) {
        for (int attempt = 1; ; attempt++) {
            try {
                var result = request.get();
                if (!temporary(result) || attempt >= ATTEMPTS) return result;
            } catch (Failure failure) {
                if (attempt >= ATTEMPTS || !retryable(failure)) throw failure;
            }
            waitBeforeRetry(attempt);
        }
    }

    private static boolean retryable(Failure failure) {
        return switch (failure.code) {
            case "CLOUD_BACKUP_NETWORK", "CLOUD_BACKUP_TIMEOUT", "CLOUD_BACKUP_QUOTA", "CLOUD_BACKUP_REMOTE" -> true;
            default -> false;
        };
    }

    private void waitBeforeRetry(int attempt) {
        try { TimeUnit.NANOSECONDS.sleep(remaining(TimeUnit.MILLISECONDS.toNanos(250L << (attempt - 1)))); }
        catch (InterruptedException failure) {
            Thread.currentThread().interrupt();
            throw new Failure("CLOUD_BACKUP_INTERRUPTED");
        }
    }

    void beginShutdownDeadline(long deadline) { shutdownDeadline.set(deadline); }
    void endShutdownDeadline() { shutdownDeadline.remove(); }

    private long remaining(long maximum) {
        Long deadline = shutdownDeadline.get();
        if (deadline == null) return maximum;
        DataBackupService.checkShutdownDeadline(deadline);
        return Math.min(maximum, Math.max(1, deadline - System.nanoTime()));
    }

    private boolean temporary(HttpResponse<byte[]> response) {
        int status = response.statusCode();
        return status == 429 || status >= 500 || status == 403 && rateLimited(response);
    }

    private boolean rateLimited(HttpResponse<byte[]> response) {
        String reason = reason(response);
        return "rateLimitExceeded".equals(reason) || "userRateLimitExceeded".equals(reason);
    }

    private String reason(HttpResponse<byte[]> response) {
        try { return read(response).path("error").path("errors").path(0).path("reason").asText(""); }
        catch (Failure ignored) { return ""; }
    }

    /** Only a short Google reason token. Bodies, messages and URLs can carry credentials or file names. */
    private String loggedReason(HttpResponse<byte[]> response) {
        String reason = reason(response);
        try {
            var error = read(response).path("error");
            if (reason.isEmpty()) reason = error.path("status").asText("");
            if (reason.isEmpty()) reason = error.asText("");
        } catch (Failure ignored) { return "none"; }
        return reason.matches("[A-Za-z0-9_.-]{1,64}") ? reason : "none";
    }

    private Failure rejection(HttpResponse<byte[]> response) {
        var request = response.request();
        String path = request.uri().getPath();
        LOG.warn("Google Drive rejected a request (call={} method={} status={} reason={})",
            path.equals(tokenEndpoint.getPath()) ? "token" : path.startsWith("/upload/") ? "upload" : "api",
            request.method(), response.statusCode(), loggedReason(response));
        return new Failure(switch (response.statusCode()) {
            case 401 -> "CLOUD_BACKUP_AUTH";
            case 403 -> rateLimited(response) || "storageQuotaExceeded".equals(reason(response)) ||
                "quotaExceeded".equals(reason(response)) ? "CLOUD_BACKUP_QUOTA" : "CLOUD_BACKUP_PERMISSION";
            case 429 -> "CLOUD_BACKUP_QUOTA";
            default -> "CLOUD_BACKUP_REMOTE";
        }, temporary(response));
    }

    private JsonNode read(HttpResponse<byte[]> response) {
        try {
            var node = json.readTree(response.body());
            if (node == null || !node.isObject()) throw new Failure("CLOUD_BACKUP_RESPONSE");
            return node;
        } catch (tools.jackson.core.JacksonException failure) { throw new Failure("CLOUD_BACKUP_RESPONSE"); }
    }

    private static boolean success(HttpResponse<?> response) { return response.statusCode() >= 200 && response.statusCode() < 300; }

    private HttpResponse<byte[]> requireSuccess(HttpResponse<byte[]> response) {
        if (!success(response)) throw rejection(response);
        return response;
    }
}
