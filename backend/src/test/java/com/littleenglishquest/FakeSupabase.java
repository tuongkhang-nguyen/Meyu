package com.littleenglishquest;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/** A private bucket in memory next to a real PostgreSQL server. */
final class FakeSupabase implements AutoCloseable {
    private static final String DATABASE = System.getenv("MEYU_SUPABASE_TEST_DB");
    private static final String PASSWORD = System.getenv("MEYU_SUPABASE_TEST_PASSWORD");
    final Map<String, byte[]> objects = new ConcurrentHashMap<>();
    final AtomicInteger downloads = new AtomicInteger();
    final AtomicInteger uploads = new AtomicInteger();
    volatile boolean rejectUploads;
    private final HttpServer server;

    static boolean available() { return DATABASE != null && !DATABASE.isBlank(); }

    FakeSupabase() throws Exception {
        sql("DROP SCHEMA IF EXISTS meyu_runtime CASCADE");
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setExecutor(java.util.concurrent.Executors.newFixedThreadPool(4, Thread.ofPlatform().daemon().factory()));
        server.createContext("/storage/v1/", exchange -> {
            try (exchange) {
                String path = exchange.getRequestURI().getPath().substring("/storage/v1/".length());
                byte[] body = exchange.getRequestBody().readAllBytes();
                if (!"server-key".equals(exchange.getRequestHeaders().getFirst("apikey"))) reply(exchange, 403, "{}");
                else if (path.equals("bucket/meyu-private")) reply(exchange, 200, "{\"id\":\"meyu-private\",\"public\":false}");
                else if (exchange.getRequestMethod().equals("POST")) {
                    uploads.incrementAndGet();
                    if (rejectUploads) reply(exchange, 413, "{}");
                    else if (objects.putIfAbsent(path.substring("object/meyu-private/".length()), body) != null)
                        reply(exchange, 400, "{\"statusCode\":\"409\",\"error\":\"Duplicate\"}");
                    else reply(exchange, 200, "{}");
                } else {
                    downloads.incrementAndGet();
                    byte[] found = objects.get(path.substring("object/authenticated/meyu-private/".length()));
                    if (found == null) reply(exchange, 400, "{\"statusCode\":\"404\"}");
                    else {
                        exchange.sendResponseHeaders(200, found.length);
                        exchange.getResponseBody().write(found);
                    }
                }
            }
        });
        server.start();
    }

    DurableStorage.Config config() {
        return DurableStorage.Config.of(DATABASE, PASSWORD, "http://127.0.0.1:" + server.getAddress().getPort(), "server-key");
    }

    static void sql(String statement) throws SQLException {
        var url = URI.create(DATABASE);
        try (var connection = DriverManager.getConnection("jdbc:postgresql://" + url.getHost() + ":" + url.getPort() + url.getPath(),
                url.getUserInfo(), PASSWORD); var update = connection.createStatement()) { update.execute(statement); }
    }

    private static void reply(com.sun.net.httpserver.HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
    }

    @Override public void close() { server.stop(0); }
}
