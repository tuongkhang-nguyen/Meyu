package com.littleenglishquest;

import static org.springframework.http.HttpStatus.FORBIDDEN;
import static org.springframework.http.HttpStatus.TOO_MANY_REQUESTS;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Objects;
import java.util.function.Function;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
class TeacherSessions {
    private static final String ROLE = TeacherSessions.class.getName() + ".role";
    private static final String ATTEMPTS = TeacherSessions.class.getName() + ".attempts";
    private static final Duration WINDOW = Duration.ofMinutes(1);
    private static final int BROWSER_LIMIT = 5;
    private static final int NETWORK_LIMIT = 60;
    private static final int ROOM_ENTRY_LIMIT = 120;
    private static final int MAX_NETWORKS = 4096;
    private enum Role { TEACHER, CHILD }
    private record Attempts(Instant expiresAt, int failures) {}
    private final byte[] accessCode;
    private final boolean withoutCode;
    private final Clock clock;
    private final byte[] networkSalt = new byte[32];
    private final LinkedHashMap<String, Attempts> networks = new LinkedHashMap<>();
    private final LinkedHashMap<String, Attempts> roomEntries = new LinkedHashMap<>();
    private Instant sweepAt = Instant.MIN;

    @Autowired
    TeacherSessions(@Value("${quest.teacher-access-code}") String accessCode,
                    @Value("${quest.local-development}") boolean localDevelopment,
                    @Value("${server.address}") String bindAddress,
                    @Value("${server.forward-headers-strategy}") String forwardHeaders,
                    @Value("${quest.demo.active:false}") boolean demo,
                    Clock clock) {
        this.accessCode = accessCode.isBlank() ? new byte[0] : accessCode.getBytes(StandardCharsets.UTF_8);
        this.withoutCode = demo || localDevelopment && "none".equalsIgnoreCase(forwardHeaders)
            && switch (bindAddress.toLowerCase(Locale.ROOT)) {
                case "127.0.0.1", "::1", "[::1]" -> true;
                default -> false;
            };
        this.clock = clock;
        new SecureRandom().nextBytes(networkSalt);
    }

    TeacherSessions(String accessCode, boolean localDevelopment, String bindAddress, String forwardHeaders, Clock clock) {
        this(accessCode, localDevelopment, bindAddress, forwardHeaders, false, clock);
    }

    boolean needsCode() {
        return accessCode.length != 0 || !withoutCode;
    }

    boolean canUnlock() {
        return accessCode.length != 0 || withoutCode;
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
        if (!canUnlock()) throw new RoomError(FORBIDDEN, "TEACHER_ACCESS_UNCONFIGURED");
        HttpSession session = request.getSession(false);
        if (session == null) {
            if (accessCode.length != 0) verifyCode(request, null, code);
            session = request.getSession();
            synchronized (session) {
                return grantTeacher(request, session);
            }
        }
        synchronized (session) {
            Object role = session.getAttribute(ROLE);
            if (role == Role.CHILD) {
                throw new RoomError(FORBIDDEN, "LIBRARY_TEACHER_ONLY");
            }
            if (role != Role.TEACHER) {
                if (accessCode.length != 0) verifyCode(request, session, code);
                return grantTeacher(request, session);
            }
            return session.getId();
        }
    }

    private String grantTeacher(HttpServletRequest request, HttpSession session) {
        request.changeSessionId();
        session.setAttribute(ROLE, Role.TEACHER);
        return session.getId();
    }

    private synchronized void verifyCode(HttpServletRequest request, HttpSession session, String code) {
        Instant now = clock.instant();
        expireAttempts(now);
        String network = networkKey(request.getRemoteAddr());
        Attempts browser = current(session == null ? null : (Attempts) session.getAttribute(ATTEMPTS), now);
        Attempts shared = current(networks.get(network), now);
        if (browser.failures() >= BROWSER_LIMIT || shared.failures() >= NETWORK_LIMIT) {
            throw new RoomError(TOO_MANY_REQUESTS, "TEACHER_ACCESS_LIMIT");
        }
        byte[] received = Objects.toString(code, "").getBytes(StandardCharsets.UTF_8);
        if (MessageDigest.isEqual(accessCode, received)) {
            if (session != null) session.removeAttribute(ATTEMPTS);
            return;
        }
        request.getSession().setAttribute(ATTEMPTS, new Attempts(browser.expiresAt(), browser.failures() + 1));
        if (!networks.containsKey(network) && networks.size() >= MAX_NETWORKS) networks.pollFirstEntry();
        networks.put(network, new Attempts(shared.expiresAt(), shared.failures() + 1));
        throw new RoomError(FORBIDDEN, "TEACHER_ACCESS_CODE");
    }

    synchronized void checkRoomEntry(HttpServletRequest request) {
        Instant now = clock.instant();
        expireAttempts(now);
        String network = networkKey(request.getRemoteAddr());
        Attempts bucket = current(roomEntries.get(network), now);
        if (bucket.failures() >= ROOM_ENTRY_LIMIT || roomEntries.size() >= MAX_NETWORKS && !roomEntries.containsKey(network)) {
            throw new RoomError(TOO_MANY_REQUESTS, "ROOM_ENTRY_LIMIT");
        }
        roomEntries.put(network, new Attempts(bucket.expiresAt(), bucket.failures() + 1));
    }

    private void expireAttempts(Instant now) {
        if (now.isBefore(sweepAt)) return;
        networks.values().removeIf(attempts -> !now.isBefore(attempts.expiresAt()));
        roomEntries.values().removeIf(attempts -> !now.isBefore(attempts.expiresAt()));
        sweepAt = now.plus(WINDOW);
    }

    private static Attempts current(Attempts attempts, Instant now) {
        return attempts == null || !now.isBefore(attempts.expiresAt()) ? new Attempts(now.plus(WINDOW), 0) : attempts;
    }

    private String networkKey(String address) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            digest.update(networkSalt);
            return HexFormat.of().formatHex(digest.digest(Objects.toString(address, "").getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }

    RoomView join(HttpServletRequest request, Function<String, RoomView> joinRoom) {
        HttpSession session = request.getSession();
        synchronized (session) {
            if (session.getAttribute(ROLE) == Role.TEACHER) {
                throw new RoomError(FORBIDDEN, "TEACHER_SESSION");
            }
            RoomView joined = joinRoom.apply(session.getId());
            session.setAttribute(ROLE, Role.CHILD);
            return joined;
        }
    }

    static String sessionId(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        return session == null ? null : session.getId();
    }
}
