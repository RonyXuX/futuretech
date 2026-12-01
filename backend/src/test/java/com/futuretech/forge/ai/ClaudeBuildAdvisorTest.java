package com.futuretech.forge.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import com.futuretech.config.ForgeAiProperties;
import com.futuretech.exception.ForgeAiException;

/** No real API calls here (they cost money); the real call is checked by hand with a key. */
class ClaudeBuildAdvisorTest {

    @Test
    void withoutAnApiKey_theAppStillStarts_andTheAdvisorAnswers503() {
        ClaudeBuildAdvisor advisor = new ClaudeBuildAdvisor(
                new ForgeAiProperties("", "claude-opus-5-5", Duration.ofSeconds(60), 1, 10));

        assertThatThrownBy(() -> advisor.suggest("catalog", "request", null))
                .isInstanceOfSatisfying(ForgeAiException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(e.getMessage()).contains("manual builder");
                    assertThat(e.getCause()).hasMessageContaining("ANTHROPIC_API_KEY");
                });
    }

    @Test
    void instructions_stateTheRulesTheAnswerIsCheckedAgainst() {
        // if a rule changes in the engine, the prompt must say so too; this keeps the two in sight
        assertThat(ClaudeBuildAdvisor.INSTRUCTIONS)
                .contains("ONLY products from the catalog", "socket", "DDR4/DDR5", "MINI_ITX < MICRO_ATX < ATX",
                        "radiator", "SFX", "1.3 x (CPU W + GPU W + 100)", "budget");
    }
}
