package com.futuretech.config;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Settings for the AI recommendations (application.properties, values from environment variables). */
@ConfigurationProperties("futuretech.forge-ai")
public record ForgeAiProperties(
        String provider,               // "gemini" (default, free tier) or "claude"; ForgeAiConfig picks the class
        String model,                  // empty = the provider's default model; one setting, no code change to switch
        String geminiApiKey,           // GEMINI_API_KEY; empty = ForgeAI answers 503, the rest of the app works
        String anthropicApiKey,        // ANTHROPIC_API_KEY; only needed with provider=claude
        Duration timeout,              // per API call, so a customer never waits minutes
        Duration fallbackTimeout,      // Gemini only: the lite model is the last chance, so it may take a little longer
        int maxRetries,                // the SDKs retry rate limits, overloads and network errors themselves
        int requestsPerHour) {         // per user: protects the free-tier quota (or the bill, on a paid key)

    public String modelOr(String providerDefault) {
        return isBlank(model) ? providerDefault : model.trim();
    }

    public static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
