package com.littleenglishquest;

import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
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
        registry.addHandler(sockets, "/ws/rooms/*").addInterceptors(new RoomHandshake());
    }

    private static class RoomHandshake implements HandshakeInterceptor {
        @Override
        public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                       WebSocketHandler handler, Map<String, Object> attributes) {
            if (!OriginPolicy.isSameOrigin(request) || !(request instanceof ServletServerHttpRequest servlet)) {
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
    private record Connection(String room, String browserSession, WebSocketSession socket) {}
    private final Map<String, Connection> connections = new ConcurrentHashMap<>();
    private final RoomService rooms;
    private final JsonMapper json;

    RoomSockets(RoomService rooms, JsonMapper json) {
        this.rooms = rooms;
        this.json = json;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        session.setTextMessageSizeLimit(128);
        String path = session.getUri().getPath();
        String code = path.substring(path.lastIndexOf('/') + 1).toUpperCase(Locale.ROOT);
        var connection = new Connection(code, (String) session.getAttributes().get("browserSession"),
            new ConcurrentWebSocketSessionDecorator(session, 5000, 65536));
        connections.put(session.getId(), connection);
        sendLatest(connection);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        Connection connection = connections.get(session.getId());
        if (connection == null) return;
        switch (message.getPayload()) {
            case "sync" -> sendLatest(connection);
            case "sync-live" -> sendLatest(connection, true);
            default -> { }
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        connections.remove(session.getId());
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        Connection connection = connections.remove(session.getId());
        if (connection != null) {
            close(connection, CloseStatus.SERVER_ERROR);
        }
    }

    @EventListener
    void changed(RoomService.Changed event) {
        for (Connection connection : connections.values()) {
            if (connection.room().equals(event.code())) {
                sendLatest(connection);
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
        connections.remove(connection.socket().getId(), connection);
        try {
            connection.socket().close(status);
        } catch (IOException ignored) {
            // The client can reconnect and request the latest snapshot.
        }
    }
}
