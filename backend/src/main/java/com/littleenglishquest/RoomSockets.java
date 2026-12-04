package com.littleenglishquest;

import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Stream;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

@Configuration
@EnableWebSocket
class SocketConfiguration implements WebSocketConfigurer {
    private final RoomSockets sockets;

    SocketConfiguration(RoomSockets sockets) {
        this.sockets = sockets;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        var registration = registry.addHandler(sockets, "/ws/rooms/*").addInterceptors(new RoomHandshake());
        String[] allowedOrigins = Stream.of(System.getenv("QUEST_PUBLIC_ORIGIN"),
                System.getenv("QUEST_DEV_TUNNEL_ORIGIN"))
            .filter(origin -> origin != null && !origin.isBlank())
            .toArray(String[]::new);
        if (allowedOrigins.length > 0) registration.setAllowedOrigins(allowedOrigins);
    }

    private static class RoomHandshake implements HandshakeInterceptor {
        @Override
        public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                       WebSocketHandler handler, Map<String, Object> attributes) {
            if (!(request instanceof ServletServerHttpRequest servlet)) {
                response.setStatusCode(HttpStatus.FORBIDDEN);
                return false;
            }
            if (!OriginPolicy.isSameOrigin(request)) {
                response.setStatusCode(HttpStatus.FORBIDDEN);
                return false;
            }
            HttpSession session = servlet.getServletRequest().getSession(false);
            if (session == null) {
                response.setStatusCode(HttpStatus.UNAUTHORIZED);
                return false;
            }
            attributes.put("browserSession", session.getId());
            return true;
        }

        @Override
        public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                   WebSocketHandler handler, Exception exception) {}
    }
}

@Component
class RoomSockets extends TextWebSocketHandler {
    private static final int MAX_BROWSER_SOCKETS = 4;
    private static final int MAX_FRAMES_PER_SECOND = 60;
    private static final long SECOND_NANOS = 1_000_000_000L;
    private record Connection(String room, String browserSession, WebSocketSession socket, AtomicLong lastPointer,
                              AtomicLong lastSteer, Inbound inbound) {}

    private static final class Inbound {
        private long window = System.nanoTime();
        private long lastSync;
        private int frames;

        synchronized boolean count(long now) {
            if (now - window >= SECOND_NANOS) {
                window = now;
                frames = 0;
            }
            return ++frames <= MAX_FRAMES_PER_SECOND;
        }

        synchronized boolean sync(long now) {
            if (lastSync != 0 && now - lastSync < SECOND_NANOS) return false;
            lastSync = now;
            return true;
        }
    }
    private record Steer(UUID run, Integer leg, Integer lane, long sequence) {}
    record Pointer(UUID g, UUID s, String r, String t, Double x, Double y, Boolean p, Boolean h) {
        boolean valid() {
            return g != null && s != null && r != null && (t == null || t.length() <= 72 &&
                x != null && x >= 0 && x <= 1 && y != null && y >= 0 && y <= 1);
        }
    }
    private final Map<String, Connection> connections = new ConcurrentHashMap<>();
    private final RoomService rooms;
    private final JsonMapper json;

    RoomSockets(RoomService rooms, JsonMapper json) {
        this.rooms = rooms;
        this.json = json;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws IOException {
        session.setTextMessageSizeLimit(256);
        String path = session.getUri().getPath();
        String code = path.substring(path.lastIndexOf('/') + 1).toUpperCase(Locale.ROOT);
        var connection = new Connection(code, (String) session.getAttributes().get("browserSession"),
            new ConcurrentWebSocketSessionDecorator(session, 5000, 65536), new AtomicLong(), new AtomicLong(), new Inbound());
        try {
            rooms.requireKnownRoom(code);
        } catch (RoomError error) {
            session.close(new CloseStatus(4004, error.code));
            return;
        }
        boolean admitted;
        synchronized (connections) {
            admitted = connections.values().stream().filter(peer -> code.equals(peer.room())
                && connection.browserSession().equals(peer.browserSession())).count() < MAX_BROWSER_SOCKETS;
            if (admitted) {
                connections.put(session.getId(), connection);
                rooms.socketPresence(code, connection.browserSession(), session.getId(), true);
            }
        }
        if (!admitted) {
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }
        sendLatest(connection);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        Connection connection = connections.get(session.getId());
        if (connection == null) return;
        long now = System.nanoTime();
        if (!connection.inbound().count(now)) {
            close(connection, CloseStatus.POLICY_VIOLATION);
            return;
        }
        switch (message.getPayload()) {
            case "sync", "sync-live" -> {
                if (!connection.inbound().sync(now)) return;
                connections.computeIfPresent(session.getId(), (id, peer) -> {
                    rooms.socketPresence(peer.room(), peer.browserSession(), id, true);
                    return peer;
                });
                sendLatest(connection, message.getPayload().equals("sync-live"));
            }
            default -> {
                String payload = message.getPayload();
                if (payload.startsWith("p ")) forwardPointer(connection, payload.substring(2));
                else if (payload.startsWith("a ")) steer(connection, payload.substring(2));
            }
        }
    }

    private void steer(Connection connection, String payload) {
        try {
            var input = json.readValue(payload, Steer.class);
            if (input == null || input.run() == null || input.leg() == null || input.lane() == null || input.lane() < 0 || input.lane() > 2) return;
            long previous = connection.lastSteer().get();
            if (input.sequence() <= previous || !connection.lastSteer().compareAndSet(previous, input.sequence())) return;
            rooms.steerAdventure(connection.room(), connection.browserSession(), connection.socket().getId(), input.run(), input.leg(), input.lane());
        } catch (JacksonException | RoomError ignored) {
            // Malformed and stale inputs do not change authoritative gameplay.
        }
    }

    private void forwardPointer(Connection source, String payload) {
        long now = System.nanoTime();
        long previous = source.lastPointer().get();
        // Allow light network jitter while keeping the browser cadence near 25 updates a second.
        if ((previous != 0 && now - previous < 25_000_000L) || !source.lastPointer().compareAndSet(previous, now)) return;
        try {
            var pointer = json.readValue(payload, Pointer.class);
            if (pointer == null || !pointer.valid()) return;
            var audience = rooms.pointerAudience(source.room(), source.browserSession(), pointer);
            if (audience.isEmpty()) return;
            var frame = new TextMessage("p " + json.writeValueAsString(pointer));
            for (var peer : connections.values()) {
                if (!peer.room().equals(source.room()) || !audience.contains(peer.browserSession())) continue;
                if (peer.socket() instanceof ConcurrentWebSocketSessionDecorator socket && socket.getBufferSize() > 0) continue;
                try {
                    peer.socket().sendMessage(frame);
                } catch (IOException | RuntimeException failure) {
                    close(peer, CloseStatus.SERVER_ERROR);
                }
            }
        } catch (JacksonException | RoomError ignored) {
            // Invalid or outdated transient frames have no effect on the room.
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        remove(session);
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        Connection connection = remove(session);
        if (connection != null) {
            close(connection, CloseStatus.SERVER_ERROR);
        }
    }

    private Connection remove(WebSocketSession session) {
        var connection = connections.remove(session.getId());
        if (connection != null) rooms.socketPresence(connection.room(), connection.browserSession(), session.getId(), false);
        return connection;
    }

    @EventListener
    void changed(RoomService.Changed event) {
        for (Connection connection : connections.values()) {
            if (connection.room().equals(event.code())) {
                sendLatest(connection);
            }
        }
    }

    @EventListener
    void adventure(RoomService.AdventureFrame event) {
        var frame = new TextMessage("a " + json.writeValueAsString(event.update()));
        for (var connection : connections.values()) {
            if (!connection.room().equals(event.code()) || !event.audience().contains(connection.browserSession())) continue;
            var socket = (ConcurrentWebSocketSessionDecorator) connection.socket();
            if (!socket.isOpen() || socket.getBufferSize() > 0) continue;
            try {
                socket.sendMessage(frame);
            } catch (IOException | RuntimeException failure) {
                close(connection, CloseStatus.SERVER_ERROR);
            }
        }
    }

    private void sendLatest(Connection connection) {
        sendLatest(connection, false);
    }

    private void sendLatest(Connection connection, boolean live) {
        try {
            RoomView view = live ? rooms.heartbeat(connection.room(), connection.browserSession())
                : rooms.snapshot(connection.room(), connection.browserSession());
            connection.socket().sendMessage(new TextMessage(json.writeValueAsString(view)));
            if (view instanceof RoomView.Ended) {
                close(connection, CloseStatus.NORMAL);
            }
        } catch (RoomError error) {
            close(connection, new CloseStatus(4004, error.code));
        } catch (IOException | RuntimeException exception) {
            close(connection, CloseStatus.SERVER_ERROR);
        }
    }

    private void close(Connection connection, CloseStatus status) {
        remove(connection.socket());
        try {
            connection.socket().close(status);
        } catch (IOException ignored) {
            // The client can reconnect and request the latest snapshot.
        }
    }
}
