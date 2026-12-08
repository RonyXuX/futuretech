package com.futuretech.dto.forge;

import java.math.BigDecimal;
import java.util.List;

import com.futuretech.entity.enums.ProductType;

/**
 * ForgeAI's answer: one build for the budget and use case, plus worthwhile trade-offs for it.
 *
 * @param build          passed the rule engine (compatible, complete, in stock)
 * @param tradeOffs      SAVE swaps first, then UPGRADE swaps; each one already checked (TradeOffService)
 * @param tradeOffSource AI, or RULES when the plain-Java optimizer answered because the AI couldn't
 * @param retried        true if the AI's first answer had problems and it was asked once to fix them
 * @param withinBudget   false when no compatible PC fits the budget; build is then the closest one above it
 * @param message        null when withinBudget; otherwise tells the customer how much more the build costs
 * @param buildSource    AI, or RULES when the plain-Java builder made the build because the AI couldn't (or is off)
 */
public record RecommendationResponse(RecommendedBuild build, List<TradeOff> tradeOffs, TradeOff.Source tradeOffSource,
                                     boolean retried, boolean withinBudget, String message,
                                     BuildSource buildSource) {

    public enum BuildSource {
        AI, RULES
    }

    /** report is the same CompatibilityReport the manual builder shows (compatible and complete here). */
    public record RecommendedBuild(String name, String summary, List<Line> items, CompatibilityReport report) {
    }

    public record Line(Long productId, String sku, String name, ProductType productType, int quantity,
                       BigDecimal unitPrice, BigDecimal lineTotal) {
    }
}
