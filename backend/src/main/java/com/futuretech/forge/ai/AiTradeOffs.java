package com.futuretech.forge.ai;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;

/**
 * The exact JSON shape of the AI's trade-off advice for one build (structured outputs, like AiRecommendation).
 * The AI only proposes; TradeOffService checks every swap before a customer sees it.
 */
public record AiTradeOffs(
        @JsonPropertyDescription("Up to 3 SAVE and up to 3 UPGRADE swaps; fewer is fine, only ones worth it")
        List<AiTradeOff> tradeOffs) {

    public enum Kind {
        SAVE, UPGRADE
    }

    public record AiTradeOff(
            @JsonPropertyDescription("SAVE: cheaper with almost the same performance. UPGRADE: a bit more money for clearly more performance")
            Kind kind,
            @JsonPropertyDescription("The id of the product in the build to replace")
            long replaceProductId,
            @JsonPropertyDescription("The id of the catalog product to use instead; must be the same type")
            long withProductId,
            @JsonPropertyDescription("One sentence for the customer: what changes and why it is worth it")
            String reason) {
    }
}
