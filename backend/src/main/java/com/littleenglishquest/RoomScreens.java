package com.littleenglishquest;

import static com.littleenglishquest.RoomView.ScreenStatus.*;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** Bounded by the room roster. Records only the activity of the game page. */
final class RoomScreens {
    private static final long FRESHNESS = Duration.ofSeconds(25).toMillis();
    private final Map<String, Activity> activity = new HashMap<>();

    private record Activity(long seenAt, boolean visible) {}

    void update(String session, long now, boolean visible) {
        activity.put(session, new Activity(now, visible));
    }

    RoomView.Screen view(String session, UUID playerId, long now) {
        var last = activity.get(session);
        var status = last == null ? UNKNOWN : now - last.seenAt() >= FRESHNESS ? STALE
            : last.visible() ? VISIBLE : BACKGROUND;
        return new RoomView.Screen(playerId, status);
    }

    void remove(String session) {
        activity.remove(session);
    }

    void clear() {
        activity.clear();
    }
}
