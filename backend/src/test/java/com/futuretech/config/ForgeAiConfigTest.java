package com.futuretech.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;

import org.junit.jupiter.api.Test;

import com.futuretech.forge.ai.ClaudeBuildAdvisor;
import com.futuretech.forge.ai.GeminiBuildAdvisor;

import tools.jackson.databind.json.JsonMapper;

class ForgeAiConfigTest {

    private final ForgeAiConfig config = new ForgeAiConfig();
    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    @Test
    void gemini_isPickedFromTheSetting_inAnyLetterCase() {
        assertThat(config.buildAdvisor(props("gemini"), jsonMapper)).isInstanceOf(GeminiBuildAdvisor.class);
        assertThat(config.buildAdvisor(props(" Gemini "), jsonMapper)).isInstanceOf(GeminiBuildAdvisor.class);
    }

    @Test
    void claude_canStillBeChosen() {
        assertThat(config.buildAdvisor(props("claude"), jsonMapper)).isInstanceOf(ClaudeBuildAdvisor.class);
    }

    @Test
    void aTypo_stopsTheAppAtStartup_withAClearMessage() {
        assertThatThrownBy(() -> config.buildAdvisor(props("gemni"), jsonMapper))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("'gemini' or 'claude'")
                .hasMessageContaining("gemni");
    }

    private static ForgeAiProperties props(String provider) {
        return new ForgeAiProperties(provider, "", "", "", Duration.ofSeconds(60), Duration.ofSeconds(60), 1, 10);
    }
}
