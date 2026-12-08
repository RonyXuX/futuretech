package com.futuretech.forge.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import com.futuretech.config.ForgeAiProperties;
import com.futuretech.exception.ForgeAiException;

/** No real API calls here (they cost money). */
class ClaudeBuildAdvisorTest {

    @Test
    void withoutAnApiKey_theAppStillStarts_andTheAdvisorAnswers503() {
        ClaudeBuildAdvisor advisor = new ClaudeBuildAdvisor(
                new ForgeAiProperties("claude", "", "", "", Duration.ofSeconds(60), Duration.ofSeconds(60), 1, 10));

        assertThatThrownBy(() -> advisor.suggest("catalog", "request", null))
                .isInstanceOfSatisfying(ForgeAiException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(e.getMessage()).contains("manual builder");
                    assertThat(e.getCause()).hasMessageContaining("ANTHROPIC_API_KEY");
                });
    }
}
