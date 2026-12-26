package com.littleenglishquest;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Images in the private Supabase bucket, named by content so an upload can be repeated safely. */
final class SupabaseObjects implements AutoCloseable {
    static final String BUCKET = "meyu-private";
    private static final int ATTEMPTS = 4;
    private final JsonMapper json;
    private final URI origin;
    private final String credential;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10))
        .followRedirects(HttpClient.Redirect.NEVER).build();

    SupabaseObjects(JsonMapper json, URI origin, String credential) {
        this.json = json;
        this.origin = origin;
        this.credential = credential;
    }

    void requirePrivateBucket() throws IOException {
        var response = send(request("/bucket/" + BUCKET).GET().build(), HttpResponse.BodyHandlers.ofByteArray());
        if (response.statusCode() != 200) throw failure(response.statusCode());
        var bucket = read(response.body());
        if (!bucket.path("public").isBoolean() || bucket.path("public").asBoolean())
            throw new IOException("Supabase bucket " + BUCKET + " must be private");
    }

    void upload(String sha256, Path file) throws IOException {
        var response = send(request(object(sha256)).header("Content-Type", "image/png").header("x-upsert", "false")
            .POST(HttpRequest.BodyPublishers.ofFile(file)).build(), HttpResponse.BodyHandlers.ofByteArray());
        int status = response.statusCode();
        if (status == 200 || status == 409) return;
        // Supabase wraps "already exists" in a 400. The name is the checksum, so the stored bytes are the same.
        if (status == 400 && "409".equals(read(response.body()).path("statusCode").asString(""))) return;
        throw failure(status);
    }

    void download(String sha256, long bytes, Path target) throws IOException {
        var response = send(request("/object/authenticated/" + object(sha256).substring("/object/".length())).GET().build(),
            info -> info.statusCode() == 200 ? HttpResponse.BodySubscribers.mapping(HttpResponse.BodySubscribers.ofFile(target,
                java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.TRUNCATE_EXISTING, java.nio.file.StandardOpenOption.WRITE), path -> new byte[0])
                : HttpResponse.BodySubscribers.ofByteArray());
        if (response.statusCode() != 200) throw failure(response.statusCode());
        if (Files.size(target) != bytes || !sha256.equals(DurableStorage.sha256(target)))
            throw new IOException("Supabase image checksum mismatch");
    }

    private static String object(String sha256) {
        return "/object/" + BUCKET + "/runtime/" + sha256.substring(0, 2) + "/" + sha256 + ".png";
    }

    private HttpRequest.Builder request(String route) {
        var request = HttpRequest.newBuilder(origin.resolve("/storage/v1" + route)).timeout(Duration.ofSeconds(30))
            .header("apikey", credential);
        // New secret keys are not JWTs and are rejected in the Authorization header.
        if (!credential.startsWith("sb_secret_")) request.header("Authorization", "Bearer " + credential);
        return request;
    }

    private HttpResponse<byte[]> send(HttpRequest request, HttpResponse.BodyHandler<byte[]> handler) throws IOException {
        for (int attempt = 1; ; attempt++) {
            try {
                var response = http.send(request, handler);
                if (attempt == ATTEMPTS || response.statusCode() != 429 && response.statusCode() < 500) return response;
            } catch (InterruptedException stopped) {
                Thread.currentThread().interrupt();
                throw new IOException("Supabase request interrupted");
            } catch (IOException failure) {
                // The message can contain the request address, so only the kind of failure is kept.
                if (attempt == ATTEMPTS) throw new IOException("Supabase request failed: " + failure.getClass().getSimpleName());
            }
            try { Thread.sleep(300L << attempt); }
            catch (InterruptedException stopped) {
                Thread.currentThread().interrupt();
                throw new IOException("Supabase request interrupted");
            }
        }
    }

    private JsonNode read(byte[] body) throws IOException {
        try { return json.readTree(body); }
        catch (tools.jackson.core.JacksonException invalid) { throw new IOException("Invalid Supabase response"); }
    }

    private static IOException failure(int status) { return new IOException("Supabase Storage HTTP " + status); }

    @Override public void close() { http.shutdownNow(); }
}
