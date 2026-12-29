package com.littleenglishquest;

import static org.junit.jupiter.api.Assertions.*;

import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.Environment;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {"quest.demo.enabled=true", "quest.teacher-access-code=real-code", "quest.supabase.enabled=false"})
@DirtiesContext
class DemoSiteTest {
    @TempDir static Path real;

    @DynamicPropertySource
    static void directory(DynamicPropertyRegistry registry) { registry.add("quest.data-dir", real::toString); }

    @Value("${local.server.port}") int port;
    @Autowired JsonMapper json;
    @Autowired Environment environment;
    @Autowired LessonStore realLessons;

    private String generation = "none";
    private final CookieManager cookies = new CookieManager();
    private final HttpClient browser = HttpClient.newBuilder().cookieHandler(cookies).followRedirects(HttpClient.Redirect.NORMAL).build();

    @Test
    void visitorsUseEverythingWithoutACodeAndNeverReachTheRealData() throws Exception {
        var lesson = realLessons.create(new Lesson.Draft("Bài thật", "", java.util.List.of()));
        var before = files(real);
        var waiting = send(browser, "GET", "/demo", null);
        assertEquals(200, waiting.statusCode());
        assertTrue(waiting.body().contains("đang chuẩn bị bản dùng thử"));
        awaitDemo();

        assertEquals("false", read("/demo/api/teacher-settings").get("requiresAccessCode").toString());
        assertEquals(403, send(browser, "GET", "/demo/api/lessons", null).statusCode());
        assertEquals(200, send(browser, "POST", "/demo/api/teacher-session", "{}").statusCode());
        var lessons = read("/demo/api/lessons");
        assertEquals(4, lessons.size());
        assertFalse(lessons.toString().contains(lesson.id().toString()));
        assertEquals(2, read("/demo/api/curricula").size());
        assertEquals(4, read("/demo/api/pupils").size());
        assertEquals("DISABLED", read("/demo/api/admin/backup/cloud/status").path("state").asString("DISABLED"));

        // The demo session opens nothing on the real site, not even under the name of its cookie.
        assertEquals(403, send(browser, "GET", "/api/lessons", null).statusCode());
        var session = cookies.getCookieStore().getCookies().stream().filter(cookie -> cookie.getName().equals("MEYU_DEMO")).findFirst().orElseThrow();
        assertEquals("/demo", session.getPath());
        var forged = HttpRequest.newBuilder(uri("/api/lessons")).header("Cookie", "JSESSIONID=" + session.getValue()
            + "; MEYU_DEMO=" + session.getValue()).build();
        assertEquals(403, HttpClient.newHttpClient().send(forged, HttpResponse.BodyHandlers.ofString()).statusCode());
        assertEquals(403, send(browser, "POST", "/api/teacher-session", "{}").statusCode());

        read("/demo/api/lessons"); // Each site has its own storage generation.
        assertEquals(201, send(browser, "POST", "/demo/api/lessons", "{\"name\":\"Bài của khách\",\"note\":\"\",\"cards\":[]}").statusCode());
        assertEquals(5, read("/demo/api/lessons").size());
        assertEquals(before, files(real));

        assertEquals(200, send(browser, "POST", "/demo/api/admin/backup/sample", "{}").statusCode());
        assertEquals(4, read("/demo/api/lessons").size());
        assertEquals(before, files(real));
        // The reset exists only inside the demo.
        assertNotEquals(200, send(browser, "POST", "/api/admin/backup/sample", "{}").statusCode());
    }

    @Test
    void onlyANewVisitorAfterAQuietTimeGetsFreshData() throws Exception {
        var backups = org.mockito.Mockito.mock(DataBackupService.class);
        var storage = new DataMaintenance(real.toString());
        var quiet = new DemoVisits(backups, storage, Duration.ZERO);
        var busy = new DemoVisits(backups, storage, Duration.ofHours(1));
        var newVisitor = new org.springframework.mock.web.MockHttpServletRequest("GET", "/demo/");
        var returning = new org.springframework.mock.web.MockHttpServletRequest("GET", "/demo/");
        returning.getSession();
        visit(busy, newVisitor);
        visit(quiet, returning);
        org.mockito.Mockito.verifyNoInteractions(backups);
        visit(quiet, new org.springframework.mock.web.MockHttpServletRequest("GET", "/demo/"));
        org.mockito.Mockito.verify(backups).restoreSample(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void healthChecksKeepTheDemoOpenWithoutDelayingFreshData() throws Exception {
        var backups = org.mockito.Mockito.mock(DataBackupService.class);
        var visits = new DemoVisits(backups, new DataMaintenance(real.toString()), Duration.ofMillis(300));
        Thread.sleep(350);
        visit(visits, new org.springframework.mock.web.MockHttpServletRequest("HEAD", "/demo/healthz"));
        assertTrue(visits.idleFor().compareTo(Duration.ofMillis(300)) < 0);
        org.mockito.Mockito.verifyNoInteractions(backups);
        visit(visits, new org.springframework.mock.web.MockHttpServletRequest("GET", "/demo/"));
        org.mockito.Mockito.verify(backups).restoreSample(org.mockito.ArgumentMatchers.any());
    }

    private static void visit(DemoVisits visits, jakarta.servlet.http.HttpServletRequest request) throws Exception {
        visits.doFilter(request, new org.springframework.mock.web.MockHttpServletResponse(), (ignored, response) -> {});
    }

    @Test
    void theDemoEnvironmentDropsProcessVariablesAndRealSettings() {
        var isolated = DemoSite.isolatedEnvironment(environment, Path.of("demo-data"));
        for (String name : System.getenv().keySet()) assertNull(isolated.getProperty(name), name);
        assertEquals("", isolated.getProperty("quest.teacher-access-code"));
        assertEquals("false", isolated.getProperty("quest.supabase.enabled"));
        assertEquals("demo-data", isolated.getProperty("quest.data-dir"));
    }

    private void awaitDemo() throws Exception {
        long deadline = System.nanoTime() + Duration.ofSeconds(60).toNanos();
        while (send(browser, "GET", "/demo/api/teacher-settings", null).statusCode() != 200) {
            assertTrue(System.nanoTime() < deadline, "The demo did not start");
            Thread.sleep(200);
        }
    }

    private JsonNode read(String path) throws Exception {
        var response = send(browser, "GET", path, null);
        assertEquals(200, response.statusCode(), path + " " + response.body());
        return json.readTree(response.body());
    }

    private HttpResponse<String> send(HttpClient client, String method, String path, String body) throws Exception {
        var request = HttpRequest.newBuilder(uri(path)).header("Origin", "http://127.0.0.1:" + port).header("Content-Type", "application/json")
            .header(DataMaintenance.GENERATION_HEADER, generation).method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body)).build();
        var response = client.send(request, HttpResponse.BodyHandlers.ofString());
        response.headers().firstValue(DataMaintenance.GENERATION_HEADER).ifPresent(value -> generation = value);
        return response;
    }

    private URI uri(String path) { return URI.create("http://127.0.0.1:" + port + path); }

    private static Set<String> files(Path root) throws Exception {
        try (var paths = Files.walk(root)) {
            var found = new TreeSet<String>();
            for (Path path : (Iterable<Path>) paths.filter(Files::isRegularFile)::iterator)
                found.add(root.relativize(path) + " " + Files.size(path));
            return found;
        }
    }
}
