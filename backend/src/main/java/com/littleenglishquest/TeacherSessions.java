package com.littleenglishquest;

import static org.springframework.http.HttpStatus.FORBIDDEN;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Objects;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
class TeacherSessions {
    private static final String ROLE = TeacherSessions.class.getName() + ".role";
    private enum Role { TEACHER, CHILD }
    private final byte[] accessCode;

    TeacherSessions(@Value("${quest.teacher-access-code}") String accessCode) {
        this.accessCode = accessCode.getBytes(StandardCharsets.UTF_8);
    }

    boolean needsCode() {
        return accessCode.length != 0;
    }

    boolean isTeacher(HttpServletRequest request) {
        return hasRole(request, Role.TEACHER);
    }

    boolean isChild(HttpServletRequest request) {
        return hasRole(request, Role.CHILD);
    }

    private static boolean hasRole(HttpServletRequest request, Role role) {
        HttpSession session = request.getSession(false);
        return session != null && session.getAttribute(ROLE) == role;
    }

    String requireTeacher(HttpServletRequest request) {
        if (!isTeacher(request)) {
            throw new RoomError(FORBIDDEN, "LIBRARY_TEACHER_ONLY");
        }
        return sessionId(request);
    }

    String unlock(HttpServletRequest request, String code) {
        HttpSession session = request.getSession();
        synchronized (session) {
            Object role = session.getAttribute(ROLE);
            if (role == Role.CHILD) {
                throw new RoomError(FORBIDDEN, "LIBRARY_TEACHER_ONLY");
            }
            if (role != Role.TEACHER) {
                byte[] received = Objects.toString(code, "").getBytes(StandardCharsets.UTF_8);
                if (needsCode() && !MessageDigest.isEqual(accessCode, received)) {
                    throw new RoomError(FORBIDDEN, "TEACHER_ACCESS_CODE");
                }
                request.changeSessionId();
                session.setAttribute(ROLE, Role.TEACHER);
            }
            return session.getId();
        }
    }

    RoomView join(HttpServletRequest request, RoomService rooms, String code, String avatar, String name) {
        HttpSession session = request.getSession();
        synchronized (session) {
            if (session.getAttribute(ROLE) == Role.TEACHER) {
                throw new RoomError(FORBIDDEN, "TEACHER_SESSION");
            }
            RoomView joined = rooms.join(code, session.getId(), avatar, name);
            session.setAttribute(ROLE, Role.CHILD);
            return joined;
        }
    }

    static String sessionId(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        return session == null ? null : session.getId();
    }
}
