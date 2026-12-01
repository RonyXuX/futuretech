package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import com.futuretech.config.ForgeAiProperties;
import com.futuretech.exception.ForgeAiException;
import com.futuretech.support.MutableClock;

class RecommendationLimiterTest {

    private final MutableClock clock = new MutableClock(Instant.parse("2026-12-01T10:00:00Z"));
    private final RecommendationLimiter limiter = new RecommendationLimiter(
            new ForgeAiProperties("", "claude-opus-5-5", Duration.ofSeconds(60), 1, 10), clock);

    @Test
    void tenPerHour_areAllowed() {
        for (int i = 0; i < 10; i++) {
            limiter.checkAllowed(5L);
        }
    }

    @Test
    void eleventh_isRefusedWith429AndTheWaitingTime() {
        for (int i = 0; i < 10; i++) {
            limiter.checkAllowed(5L);
        }
        clock.advance(Duration.ofMinutes(20));

        assertThatThrownBy(() -> limiter.checkAllowed(5L))
                .isInstanceOfSatisfying(ForgeAiException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
                    assertThat(e.getRetryAfter()).isEqualTo(Duration.ofMinutes(40));   // rest of the hour
                });
    }

    @Test
    void afterTheHour_itWorksAgain() {
        for (int i = 0; i < 10; i++) {
            limiter.checkAllowed(5L);
        }
        clock.advance(Duration.ofHours(1));

        assertThatCode(() -> limiter.checkAllowed(5L)).doesNotThrowAnyException();
    }

    @Test
    void everyUser_hasTheirOwnLimit() {
        for (int i = 0; i < 10; i++) {
            limiter.checkAllowed(5L);
        }
        assertThatCode(() -> limiter.checkAllowed(6L)).doesNotThrowAnyException();
    }
}
