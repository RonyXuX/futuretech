package com.futuretech.config;

import java.util.Locale;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.futuretech.forge.ai.BuildAdvisor;
import com.futuretech.forge.ai.ClaudeBuildAdvisor;
import com.futuretech.forge.ai.GeminiBuildAdvisor;

import tools.jackson.databind.json.JsonMapper;

@Configuration
@EnableConfigurationProperties(ForgeAiProperties.class)
public class ForgeAiConfig {

    /**
     * The one place that picks the AI provider. Everything else only knows the BuildAdvisor interface,
     * so switching provider is a setting (FORGE_AI_PROVIDER), not a code change.
     */
    @Bean
    BuildAdvisor buildAdvisor(ForgeAiProperties props, JsonMapper jsonMapper) {
        String provider = props.provider() == null ? "" : props.provider().trim().toLowerCase(Locale.ROOT);
        return switch (provider) {
            case "gemini" -> new GeminiBuildAdvisor(props, jsonMapper);
            case "claude" -> new ClaudeBuildAdvisor(props);
            // fail at startup with a clear message, not later with a confusing one
            default -> throw new IllegalStateException(
                    "FORGE_AI_PROVIDER must be 'gemini' or 'claude', not '" + props.provider() + "'");
        };
    }
}
