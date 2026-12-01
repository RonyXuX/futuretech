package com.futuretech.config;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Settings for the AI recommendations (application.properties, values from environment variables). */
@ConfigurationProperties("futuretech.forge-ai")
public record ForgeAiProperties(
        String apiKey,                 // ANTHROPIC_API_KEY; empty = ForgeAI answers 503, the rest of the app works
        String model,                  // e.g. claude-opus-5-5; one setting, so switching models needs no code change
        Duration timeout,              // per API call, so a customer never waits minutes
        int maxRetries,                // the SDK retries rate limits, overloads and network errors itself
        int requestsPerHour) {         // per user: every call costs money
}
