package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import com.futuretech.config.ForgeAiProperties;
import com.futuretech.dto.forge.AiQuota;
import com.futuretech.exception.ForgeAiException;
import com.futuretech.support.MutableClock;

class RecommendationLimiterTest {

    private final MutableClock clock = new MutableClock(Instant.parse("2026-12-01T10:00:00Z"));
    private final RecommendationLimiter limiter = new RecommendationLimiter(
            new ForgeAiProperties("gemini", "", "", "", Duration.ofSeconds(60), Duration.ofSeconds(60), 1, 10), clock);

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

    @Test
    void quota_noRequestsYet_isTheFullLimit_withNoResetTime() {
        assertThat(limiter.quota(5L)).isEqualTo(new AiQuota(10, 10, null));
    }

    @Test
    void quota_countsDown_andSaysWhenTheHourEnds_withoutUsingARequest() {
        limiter.checkAllowed(5L);
        limiter.checkAllowed(5L);
        limiter.checkAllowed(5L);
        clock.advance(Duration.ofMinutes(15));

        assertThat(limiter.quota(5L)).isEqualTo(new AiQuota(10, 7, 45L * 60));
        assertThat(limiter.quota(5L).remaining()).isEqualTo(7);   // asking twice uses nothing
        assertThat(limiter.quota(6L).remaining()).isEqualTo(10);
    }

    @Test
    void quota_neverBelowZero_afterRefusedTries_andFullAgainAfterTheHour() {
        for (int i = 0; i < 12; i++) {
            try {
                limiter.checkAllowed(5L);
            } catch (ForgeAiException refused) {
                // the 11th and 12th are refused (429) but still counted
            }
        }
        assertThat(limiter.quota(5L).remaining()).isZero();

        clock.advance(Duration.ofHours(1));
        assertThat(limiter.quota(5L)).isEqualTo(new AiQuota(10, 10, null));
    }

    @Test
    void giveBack_returnsOneRequest_butNeverMoreThanWereUsed() {
        limiter.checkAllowed(5L);
        limiter.checkAllowed(5L);
        limiter.giveBack(5L);
        assertThat(limiter.quota(5L).remaining()).isEqualTo(9);

        limiter.giveBack(5L);
        limiter.giveBack(5L);   // one more than was used
        assertThat(limiter.quota(5L).remaining()).isEqualTo(10);
        limiter.giveBack(6L);   // never asked: nothing happens
        assertThat(limiter.quota(6L).remaining()).isEqualTo(10);
    }
}
