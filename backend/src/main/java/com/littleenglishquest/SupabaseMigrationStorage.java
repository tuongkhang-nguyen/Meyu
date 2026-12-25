package com.littleenglishquest;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import tools.jackson.databind.json.JsonMapper;

final class SupabaseMigrationStorage implements MigrationImageStorage {
    private static final String BUCKET = "meyu-private";
    private final JsonMapper json;
    private final URI origin;
    private final String credential;
    private final Duration timeout;
    private final long maxBytes;
    private final HttpClient client;
    private boolean bucketVerified;
    private final java.util.concurrent.ScheduledExecutorService deadlines =
        Executors.newSingleThreadScheduledExecutor(Thread.ofPlatform().daemon().factory());

    SupabaseMigrationStorage(JsonMapper json, URI origin, String credential, Duration timeout, long maxBytes) {
        this(json, origin, credential, timeout, maxBytes,
            HttpClient.newBuilder().connectTimeout(timeout).followRedirects(HttpClient.Redirect.NEVER).build());
    }

    SupabaseMigrationStorage(JsonMapper json, URI origin, String credential, Duration timeout, long maxBytes, HttpClient client) {
        if (!"https".equalsIgnoreCase(origin.getScheme()) || origin.getHost() == null || origin.getUserInfo() != null
            || origin.getQuery() != null || origin.getFragment() != null || !origin.getPath().matches("/?")
            || credential == null || credential.isBlank() || credential.chars().anyMatch(Character::isWhitespace))
            throw new IllegalArgumentException("Invalid private storage configuration");
        this.json = json;
        this.origin = origin;
        this.credential = credential;
        this.timeout = timeout;
        this.maxBytes = maxBytes;
        this.client = client;
    }

    @Override public void upload(Key key, Path source, Metadata expected) throws IOException {
        try (var input = Files.newInputStream(source, NOFOLLOW_LINKS)) {
            MigrationImageStorage.verify(expected, Optional.of(MigrationImageStorage.png(input, maxBytes)));
        }
        if (metadata(key).isEmpty()) {
            var request = request("/object/" + BUCKET + "/" + key.path()).header("Content-Type", MIME).header("x-upsert", "false")
                .POST(HttpRequest.BodyPublishers.ofFile(source)).build();
            var result = send(request, 16_384);
            try (var body = result.body()) {
                // Supabase may return a 400 or 409 for a concurrently created key.
                if (result.status() >= 300 && result.status() != 409 && result.status() != 400) throw storageError(result.status());
            }
        }
        MigrationImageStorage.verify(expected, metadata(key));
    }

    @Override public InputStream open(Key key) throws IOException {
        var result = get(key);
        if (result.status() == 200) return result.body();
        result.body().close();
        throw storageError(result.status());
    }

    @Override public Optional<Metadata> metadata(Key key) throws IOException {
        var result = get(key);
        try (var body = result.body()) {
            if (result.status() == 404) return Optional.empty();
            if (result.status() == 400 && legacyObjectMissing(body)) return Optional.empty();
            if (result.status() != 200) throw storageError(result.status());
            return Optional.of(MigrationImageStorage.png(body, maxBytes));
        }
    }

    @Override public void delete(Key key, Metadata expected) throws IOException {
        MigrationImageStorage.verify(expected, metadata(key));
        var result = send(request("/object/" + BUCKET + "/" + key.path()).DELETE().build(), 16_384);
        try (var body = result.body()) {
            if (result.status() >= 300) throw storageError(result.status());
        }
    }

    @Override public Optional<URI> temporaryUrl(Key key, Duration lifetime) throws IOException {
        long seconds = lifetime.toSeconds();
        if (seconds < 1 || seconds > 120) throw new IllegalArgumentException("Signed URL must expire in 1–120 seconds");
        requirePrivateBucket();
        String route = "/object/sign/" + BUCKET + "/" + key.path();
        var result = send(request(route).header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(Map.of("expiresIn", seconds)))).build(), 16_384);
        try (var input = result.body()) {
            if (result.status() >= 300) throw storageError(result.status());
            try {
                String value = json.readTree(input).path("signedURL").asString();
                URI returned = URI.create(value);
                if (returned.isAbsolute() || returned.getRawAuthority() != null || returned.getFragment() != null
                    || !route.equals(returned.getRawPath()) || returned.getRawQuery() == null)
                    throw new IOException("Invalid signed storage URL");
                return Optional.of(origin.resolve("/storage/v1" + returned));
            } catch (RuntimeException failure) { throw new IOException("Invalid signed storage response"); }
        }
    }

    private HttpRequest.Builder request(String route) {
        var request = HttpRequest.newBuilder(origin.resolve("/storage/v1" + route)).timeout(timeout).header("apikey", credential);
        if (!credential.startsWith("sb_secret_")) request.header("Authorization", "Bearer " + credential);
        return request;
    }

    private Result get(Key key) throws IOException {
        requirePrivateBucket();
        return send(request("/object/authenticated/" + BUCKET + "/" + key.path()).GET().build(), maxBytes);
    }

    private synchronized void requirePrivateBucket() throws IOException {
        if (bucketVerified) return;
        var result = send(request("/bucket/" + BUCKET).GET().build(), 16_384);
        try (var input = result.body()) {
            if (result.status() != 200) throw storageError(result.status());
            try {
                var bucket = json.readTree(input);
                if (bucket == null || !BUCKET.equals(bucket.path("id").asString()) ||
                    !bucket.path("public").isBoolean() || bucket.path("public").asBoolean())
                    throw new IOException("Migration requires a private storage bucket");
            } catch (RuntimeException failure) {
                throw new IOException("Invalid storage bucket response");
            }
            bucketVerified = true;
        }
    }

    private record Result(int status, InputStream body) {}

    private Result send(HttpRequest request, long limit) throws IOException {
        try {
            var response = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
            var body = response.body();
            var expiry = deadlines.schedule(() -> {
                try { body.close(); }
                catch (IOException ignored) { /* Unblocks a stalled response body. */ }
            }, timeout.toMillis(), TimeUnit.MILLISECONDS);
            var closable = new FilterInputStream(body) {
                @Override public void close() throws IOException { expiry.cancel(false); super.close(); }
            };
            return new Result(response.statusCode(), MigrationImageStorage.bounded(closable, limit));
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IOException("Private storage request interrupted");
        } catch (IOException failure) {
            throw new IOException("Private storage request failed");
        }
    }

    private static IOException storageError(int status) { return new IOException("Private storage HTTP " + status); }

    private boolean legacyObjectMissing(InputStream body) throws IOException {
        byte[] data = body.readNBytes(16_385);
        if (data.length > 16_384) return false;
        try {
            var error = json.readTree(data);
            return error != null && (error.path("statusCode").asInt(-1) == 404
                || "404".equals(error.path("statusCode").asString()));
        } catch (RuntimeException invalid) { return false; }
    }

    @Override public void close() {
        deadlines.shutdownNow();
        client.close();
    }
}
