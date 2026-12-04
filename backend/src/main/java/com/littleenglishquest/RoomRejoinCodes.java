package com.littleenglishquest;

import static org.springframework.http.HttpStatus.*;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/** Lives under the room lock. Only the latest code for each seat can be redeemed. */
final class RoomRejoinCodes {
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final Duration LIFETIME = Duration.ofMinutes(3);
    private static final Duration TRY_WINDOW = Duration.ofMinutes(1);
    private static final int SESSION_LIMIT = 5;
    private static final int SOURCE_LIMIT = 60;
    private static final int MAX_BUCKETS = 4096;
    private final Map<String, Ticket> tickets = new HashMap<>();
    private final Map<String, Attempts> sessions = new HashMap<>();
    private final Map<String, Attempts> sources = new HashMap<>();

    private record Ticket(String player, Instant expiresAt) {}
    private record Attempts(Instant expiresAt, int failures) {}

    RoomView.RejoinCode issue(String player, Instant now, Instant roomExpiry, SecureRandom random) {
        tickets.values().removeIf(ticket -> ticket.player().equals(player) || !now.isBefore(ticket.expiresAt()));
        String code;
        do {
            StringBuilder next = new StringBuilder(6);
            for (int i = 0; i < 6; i++) next.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
            code = next.toString();
        } while (tickets.containsKey(code));
        Instant expiry = now.plus(LIFETIME);
        if (roomExpiry.isBefore(expiry)) expiry = roomExpiry;
        tickets.put(code, new Ticket(player, expiry));
        return new RoomView.RejoinCode(code, expiry);
    }

    String redeem(String code, String session, String source, Instant now) {
        sessions.values().removeIf(attempts -> !now.isBefore(attempts.expiresAt()));
        sources.values().removeIf(attempts -> !now.isBefore(attempts.expiresAt()));
        var fresh = new Attempts(now.plus(TRY_WINDOW), 0);
        var browser = sessions.getOrDefault(session, fresh);
        var network = sources.getOrDefault(source, fresh);
        if (browser.failures() >= SESSION_LIMIT || network.failures() >= SOURCE_LIMIT
            || (browser == fresh && sessions.size() >= MAX_BUCKETS)
            || (network == fresh && sources.size() >= MAX_BUCKETS)) {
            throw new RoomError(TOO_MANY_REQUESTS, "REJOIN_LIMIT");
        }
        Ticket ticket = tickets.remove(Objects.toString(code, "").strip().toUpperCase(Locale.ROOT));
        if (ticket == null || !now.isBefore(ticket.expiresAt())) {
            sessions.put(session, new Attempts(browser.expiresAt(), browser.failures() + 1));
            sources.put(source, new Attempts(network.expiresAt(), network.failures() + 1));
            throw new RoomError(BAD_REQUEST, "REJOIN_INVALID");
        }
        return ticket.player();
    }

    void remove(String player) {
        tickets.values().removeIf(ticket -> ticket.player().equals(player));
    }

    void clear() {
        tickets.clear();
        sessions.clear();
        sources.clear();
    }
}
