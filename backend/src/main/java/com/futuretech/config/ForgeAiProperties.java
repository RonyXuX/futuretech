package com.futuretech.config;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Settings for the AI recommendations (application.properties, values from environment variables). */
@ConfigurationProperties("futuretech.forge-ai")
public record ForgeAiProperties(
        String model,                  // empty = GeminiBuildAdvisor's default model; one setting, no code change to switch
        String geminiApiKey,           // GEMINI_API_KEY; empty = the rule engine builds every PC, the rest of the app works
        Duration timeout,              // per API call, so a customer never waits minutes
        Duration fallbackTimeout,      // the lite model is the last chance, so it may take a little longer
        int maxRetries,                // the SDK retries rate limits, overloads and network errors themselves
        int requestsPerHour,           // per user: protects the free-tier quota (or the bill, on a paid key)
        Mode mode) {                   // FORGE_AI_MODE; missing = AI

    /** AI: Gemini first, the rule engine when it fails. RULES: never call Gemini (instant, works offline). */
    public enum Mode {
        AI, RULES
    }

    public boolean aiEnabled() {
        return mode != Mode.RULES;
    }

    public String modelOr(String defaultModel) {
        return isBlank(model) ? defaultModel : model.trim();
    }

    public static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
