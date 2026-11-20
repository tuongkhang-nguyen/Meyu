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
    private static final int MAX_FAILURES = 15;
    private final Map<String, Ticket> tickets = new HashMap<>();
    private Instant retryAt = Instant.MIN;
    private int failures;

    private record Ticket(String player, Instant expiresAt) {}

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

    String redeem(String code, Instant now) {
        if (!now.isBefore(retryAt)) {
            retryAt = now.plus(TRY_WINDOW);
            failures = 0;
        }
        if (failures >= MAX_FAILURES) throw new RoomError(TOO_MANY_REQUESTS, "REJOIN_LIMIT");
        Ticket ticket = tickets.remove(Objects.toString(code, "").strip().toUpperCase(Locale.ROOT));
        if (ticket == null || !now.isBefore(ticket.expiresAt())) {
            failures++;
            throw new RoomError(BAD_REQUEST, "REJOIN_INVALID");
        }
        return ticket.player();
    }

    void remove(String player) {
        tickets.values().removeIf(ticket -> ticket.player().equals(player));
    }

    void clear() {
        tickets.clear();
    }
}
