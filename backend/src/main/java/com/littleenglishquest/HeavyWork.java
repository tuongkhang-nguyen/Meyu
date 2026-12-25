package com.littleenglishquest;

import static org.springframework.http.HttpStatus.TOO_MANY_REQUESTS;

import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/** Runs one photo decode or PDF operation at a time. Each can take a large share of the heap on a 512 MB instance. */
final class HeavyWork {
    private static final Semaphore TURN = new Semaphore(1, true);
    private static final long PATIENCE_SECONDS = 35;

    private HeavyWork() {}

    static <T> T run(String busyCode, Supplier<T> work) {
        return run(busyCode, PATIENCE_SECONDS, work);
    }

    static <T> T run(String busyCode, long patienceSeconds, Supplier<T> work) {
        try {
            if (!TURN.tryAcquire(patienceSeconds, TimeUnit.SECONDS)) throw new RoomError(TOO_MANY_REQUESTS, busyCode);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new RoomError(TOO_MANY_REQUESTS, busyCode);
        }
        try { return work.get(); }
        finally { TURN.release(); }
    }
}
