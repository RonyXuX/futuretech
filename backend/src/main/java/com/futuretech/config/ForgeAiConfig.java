package com.futuretech.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.futuretech.exception.ForgeAiException;
import com.futuretech.forge.ai.BuildAdvisor;
import com.futuretech.forge.ai.GeminiBuildAdvisor;

import tools.jackson.databind.json.JsonMapper;

@Configuration
@EnableConfigurationProperties(ForgeAiProperties.class)
public class ForgeAiConfig {

    /**
     * The services only know the BuildAdvisor interface, so tests can give them a fake AI instead of Gemini.
     * FORGE_AI_MODE=rules gives an advisor that is always unavailable: the services then take the same
     * plain-Java path they take when Gemini is down, without waiting for Google first.
     */
    @Bean
    BuildAdvisor buildAdvisor(ForgeAiProperties props, JsonMapper jsonMapper) {
        if (!props.aiEnabled()) {
            return (catalog, request, feedback) -> {
                throw ForgeAiException.unavailable(new IllegalStateException("FORGE_AI_MODE=rules: the AI is switched off"));
            };
        }
        return new GeminiBuildAdvisor(props, jsonMapper);
    }
}
