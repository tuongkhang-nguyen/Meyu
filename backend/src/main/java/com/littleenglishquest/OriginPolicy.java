package com.littleenglishquest;

import java.net.URI;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.web.util.WebUtils;

final class OriginPolicy {
    private OriginPolicy() {}

    static void require(HttpServletRequest request) {
        if (!isSameOrigin(new ServletServerHttpRequest(request))) {
            throw new RoomError(HttpStatus.FORBIDDEN, "ORIGIN_DENIED");
        }
    }

    static boolean isSameOrigin(ServerHttpRequest request) {
        String origin = request.getHeaders().getOrigin();
        if (origin == null || origin.equals("null")) {
            return false;
        }
        String publicOrigin = System.getenv("QUEST_PUBLIC_ORIGIN");
        if (publicOrigin != null && !publicOrigin.isBlank()) {
            if (matchesOrigin(origin, publicOrigin)) return true;
            String devTunnelOrigin = System.getenv("QUEST_DEV_TUNNEL_ORIGIN");
            return devTunnelOrigin != null && !devTunnelOrigin.isBlank()
                && matchesOrigin(origin, devTunnelOrigin);
        }
        try {
            return WebUtils.isSameOrigin(request);
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    private static boolean matchesOrigin(String origin, String expected) {
        try {
            URI actualUri = URI.create(origin);
            URI expectedUri = URI.create(expected);
            return validOrigin(actualUri) && validOrigin(expectedUri)
                && actualUri.getScheme().equalsIgnoreCase(expectedUri.getScheme())
                && actualUri.getHost().equalsIgnoreCase(expectedUri.getHost())
                && effectivePort(actualUri) == effectivePort(expectedUri);
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    private static boolean validOrigin(URI uri) {
        return uri.getScheme() != null && uri.getHost() != null && uri.getUserInfo() == null
            && (uri.getRawPath() == null || uri.getRawPath().isEmpty())
            && uri.getQuery() == null && uri.getFragment() == null;
    }

    static boolean isPublicHttpsOrigin(String value) {
        try {
            URI uri = URI.create(value);
            return validOrigin(uri) && "https".equalsIgnoreCase(uri.getScheme())
                && (uri.getPort() == -1 || uri.getPort() > 0 && uri.getPort() <= 65535);
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }

    private static int effectivePort(URI uri) {
        if (uri.getPort() != -1) return uri.getPort();
        return switch (uri.getScheme().toLowerCase()) {
            case "https", "wss" -> 443;
            case "http", "ws" -> 80;
            default -> -1;
        };
    }
}
