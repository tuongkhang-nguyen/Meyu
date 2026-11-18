package com.littleenglishquest;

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
        try {
            return WebUtils.isSameOrigin(request);
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }
}
