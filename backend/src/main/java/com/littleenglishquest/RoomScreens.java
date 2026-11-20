package com.littleenglishquest;

import static com.littleenglishquest.RoomView.ScreenStatus.*;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** Bounded by the room roster. Records only the activity of the game page. */
final class RoomScreens {
    private static final long FRESHNESS = Duration.ofSeconds(25).toMillis();
    private static final long HELP_LIFETIME = Duration.ofSeconds(60).toMillis();
    private final Map<String, Activity> activity = new HashMap<>();
    private final Map<String, Guidance> guidance = new HashMap<>();

    private record Activity(long seenAt, boolean visible, int width, RoomView.ScreenPanel panel) {}
    private record Guidance(RoomView.ScreenHelp help, boolean shown) {}

    void update(String session, long now, boolean visible, int width, RoomView.ScreenPanel panel, UUID shown) {
        activity.put(session, new Activity(now, visible, width, panel));
        var pending = guidance.get(session);
        if (visible && pending != null && !pending.shown() && pending.help().id().equals(shown)
            && pending.help().expiresAt() > now) {
            guidance.put(session, new Guidance(pending.help(), true));
        }
    }

    void send(String session, RoomView.ScreenAction action, long now) {
        guidance.put(session, new Guidance(new RoomView.ScreenHelp(UUID.randomUUID(), action, now + HELP_LIFETIME), false));
    }

    RoomView.ScreenHelp pendingHelp(String session, long now) {
        var pending = guidance.get(session);
        return pending == null || pending.help().expiresAt() <= now ? null : pending.help();
    }

    RoomView.Screen view(String session, UUID playerId, RoomView.State stage, long now) {
        var last = activity.get(session);
        var status = last == null ? UNKNOWN : now - last.seenAt() >= FRESHNESS ? STALE
            : last.visible() ? VISIBLE : BACKGROUND;
        var panel = last == null ? RoomView.ScreenPanel.MAIN : panelFor(stage, last.panel());
        var pending = guidance.get(session);
        return new RoomView.Screen(playerId, status, last == null ? null : last.width(), panel,
            pending == null ? null : pending.help(), pending != null && pending.shown());
    }

    static RoomView.ScreenPanel panelFor(RoomView.State stage, RoomView.ScreenPanel panel) {
        return switch (panel) {
            case NAME, AVATAR -> stage == RoomView.State.LOBBY ? panel : RoomView.ScreenPanel.MAIN;
            case WAITING -> stage == RoomView.State.FINISHED ? panel : RoomView.ScreenPanel.MAIN;
            case MAIN -> panel;
        };
    }

    void remove(String session) {
        activity.remove(session);
        guidance.remove(session);
    }

    void clear() {
        activity.clear();
        guidance.clear();
    }
}
