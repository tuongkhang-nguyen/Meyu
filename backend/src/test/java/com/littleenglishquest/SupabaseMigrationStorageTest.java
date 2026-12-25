package com.littleenglishquest;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

class SupabaseMigrationStorageTest {
    @TempDir Path temporary;
    private static final URI ORIGIN = URI.create("https://storage-fixture.invalid");
    private static final String BUCKET = "/storage/v1/bucket/meyu-private";

    @Test
    void rejectsPublicBucketBeforeAnyObjectCall() throws Exception {
        var client = mock(HttpClient.class);
        when(client.send(any(HttpRequest.class), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<InputStream>>any()))
            .thenAnswer(call -> {
                HttpRequest request = call.getArgument(0);
                assertThat(request.uri().getPath()).isEqualTo(BUCKET);
                return json(200, "{\"id\":\"meyu-private\",\"public\":true}");
            });
        try (var storage = storage(client)) {
            assertThatThrownBy(() -> storage.metadata(key())).isInstanceOf(IOException.class).hasMessageContaining("private storage bucket");
        }
        verify(client, times(1)).send(any(HttpRequest.class), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<InputStream>>any());
    }

    @Test
    void usesImmutableUploadsVerifiesBytesAndSignsOnlyTheRequestedKey() throws Exception {
        var client = mock(HttpClient.class);
        var key = key();
        Path image = temporary.resolve("demo.png");
        ImageIO.write(new BufferedImage(3, 4, BufferedImage.TYPE_INT_RGB), "png", image.toFile());
        byte[] content = Files.readAllBytes(image);
        var meta = MigrationImageStorage.png(new ByteArrayInputStream(content), 1024);
        var paths = new ArrayList<String>();
        when(client.send(any(HttpRequest.class), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<InputStream>>any()))
            .thenAnswer(call -> {
                HttpRequest request = call.getArgument(0);
                String path = request.uri().getRawPath();
                paths.add(path);
                assertThat(request.uri().getHost()).isEqualTo(ORIGIN.getHost());
                assertThat(request.headers().firstValue("apikey")).contains("sb_secret_fixture");
                assertThat(request.headers().firstValue("Authorization")).isEmpty();
                if (path.equals(BUCKET)) return json(200, "{\"id\":\"meyu-private\",\"public\":false}");
                if (request.method().equals("POST") && path.startsWith("/storage/v1/object/meyu-private/")) {
                    assertThat(request.headers().firstValue("x-upsert")).contains("false");
                    assertThat(request.headers().firstValue("Content-Type")).contains("image/png");
                    return json(200, "{}");
                }
                if (request.method().equals("POST") && path.startsWith("/storage/v1/object/sign/meyu-private/"))
                    return json(200, "{\"signedURL\":\"/object/sign/meyu-private/" + key.path() + "?token=fixture\"}");
                assertThat(path).isEqualTo("/storage/v1/object/authenticated/meyu-private/" + key.path());
                return paths.size() == 2 ? json(400, "{\"statusCode\":\"404\"}") : reply(200, content);
            });
        try (var storage = storage(client)) {
            storage.upload(key, image, meta);
            assertThat(storage.metadata(key)).contains(meta);
            assertThat(storage.temporaryUrl(key, Duration.ofSeconds(60))).contains(
                ORIGIN.resolve("/storage/v1/object/sign/meyu-private/" + key.path() + "?token=fixture"));
        }
        assertThat(paths.stream().filter(BUCKET::equals).count()).isOne();
    }

    private static SupabaseMigrationStorage storage(HttpClient client) {
        return new SupabaseMigrationStorage(JsonMapper.builder().build(), ORIGIN, "sb_secret_fixture",
            Duration.ofSeconds(2), 16_384, client);
    }

    private static MigrationImageStorage.Key key() {
        return MigrationImageStorage.Key.image(new MigrationRepositories.Owner(UUID.randomUUID()), UUID.randomUUID());
    }

    private static HttpResponse<InputStream> json(int status, String body) { return reply(status, body.getBytes(StandardCharsets.UTF_8)); }
    @SuppressWarnings("unchecked")
    private static HttpResponse<InputStream> reply(int status, byte[] body) {
        var response = (HttpResponse<InputStream>) mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(status);
        when(response.body()).thenReturn(new ByteArrayInputStream(body));
        return response;
    }
}
