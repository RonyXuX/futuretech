package com.futuretech.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.futuretech.forge.ai.BuildAdvisor;
import com.futuretech.forge.ai.GeminiBuildAdvisor;

import tools.jackson.databind.json.JsonMapper;

@Configuration
@EnableConfigurationProperties(ForgeAiProperties.class)
public class ForgeAiConfig {

    /** The services only know the BuildAdvisor interface, so tests can give them a fake AI instead of Gemini. */
    @Bean
    BuildAdvisor buildAdvisor(ForgeAiProperties props, JsonMapper jsonMapper) {
        return new GeminiBuildAdvisor(props, jsonMapper);
    }
}
