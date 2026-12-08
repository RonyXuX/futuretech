package com.futuretech.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

import com.futuretech.config.ForgeAiProperties;
import com.futuretech.dto.forge.AiQuota;
import com.futuretech.exception.ForgeAiException;

/**
 * At most N AI recommendations per user per hour (fixed window, like LoginRateLimiter).
 * Every recommendation is a paid API call, so one account can't run up the bill.
 * In memory: fine for one server, and a restart only resets the counters.
 */
@Component
public class RecommendationLimiter {

    private static final Duration WINDOW = Duration.ofHours(1);

    private final Map<Long, Window> windows = new ConcurrentHashMap<>();
    private final int maxPerWindow;
    private final Clock clock;

    public RecommendationLimiter(ForgeAiProperties props, Clock clock) {
        this.maxPerWindow = props.requestsPerHour();
        this.clock = clock;
    }

    private record Window(Instant start, int count) {
        boolean isOver(Instant now) {
            return !now.isBefore(start.plus(WINDOW));
        }
    }

    public void checkAllowed(Long userId) {
        Instant now = clock.instant();
        // finished windows mean nothing any more; dropping them keeps the map from growing forever
        windows.values().removeIf(w -> w.isOver(now));
        // compute() is atomic per key, so two parallel requests can't both slip through
        Window window = windows.compute(userId, (id, w) ->
                w == null || w.isOver(now) ? new Window(now, 1) : new Window(w.start(), w.count() + 1));
        if (window.count() > maxPerWindow) {
            throw ForgeAiException.tooManyRequests(Duration.between(now, window.start().plus(WINDOW)));
        }
    }

    /**
     * Undo one counted request: the AI never answered (Google busy or down), so the customer shouldn't lose
     * one of their tries for our provider's outage.
     */
    public void giveBack(Long userId) {
        Instant now = clock.instant();
        windows.computeIfPresent(userId, (id, w) ->
                w.isOver(now) || w.count() <= 0 ? w : new Window(w.start(), w.count() - 1));
    }

    /** What is left of this hour's requests, without using one (the page shows "7 of 10 left"). */
    public AiQuota quota(Long userId) {
        Instant now = clock.instant();
        Window window = windows.get(userId);
        if (window == null || window.isOver(now)) {
            return new AiQuota(maxPerWindow, maxPerWindow, null);
        }
        // count also includes refused tries (429), so it can be above the maximum
        int remaining = Math.max(0, maxPerWindow - window.count());
        long seconds = Duration.between(now, window.start().plus(WINDOW)).toSeconds();
        return new AiQuota(maxPerWindow, remaining, seconds);
    }
}
