package com.futuretech.forge.ai;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;

/**
 * The exact JSON shape Gemini must answer with. GeminiBuildAdvisor sends a responseSchema that mirrors these
 * records (a test keeps the two equal), and the API forces the reply to match it, so we never parse free text.
 * The descriptions are part of the schema the model sees.
 */
public record AiRecommendation(
        @JsonPropertyDescription("1 to 3 different builds, for example a budget, a balanced and a performance option")
        List<AiBuild> builds) {

    public record AiBuild(
            @JsonPropertyDescription("Short name, e.g. \"Balanced 1440p gaming PC\"")
            String name,
            @JsonPropertyDescription("2-3 sentences for the customer: why these parts fit their use and budget")
            String summary,
            @JsonPropertyDescription("Every part of the PC. Only product ids from the catalog.")
            List<AiPart> parts) {
    }

    public record AiPart(
            @JsonPropertyDescription("The id of a product from the catalog")
            long productId,
            @JsonPropertyDescription("How many: 1 for everything except RAM kits or drives")
            int quantity) {
    }
}
