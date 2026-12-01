package com.futuretech.dto.forge;

import java.math.BigDecimal;
import java.util.List;

import com.futuretech.entity.enums.ProductType;

/**
 * Every build here passed the rule engine (compatible, complete, in stock).
 *
 * @param builds       within the budget; or, when withinBudget is false, the closest builds above it, cheapest first
 * @param retried      true if the AI's first answer had problems and it was asked once to fix them
 * @param withinBudget false when no compatible PC fits the budget
 * @param message      null when withinBudget; otherwise tells the customer how much more the closest build costs
 */
public record RecommendationResponse(List<RecommendedBuild> builds, boolean retried, boolean withinBudget,
                                     String message) {

    /** report is the same CompatibilityReport the manual builder shows (compatible and complete here). */
    public record RecommendedBuild(String name, String summary, List<Line> items, CompatibilityReport report) {
    }

    public record Line(Long productId, String sku, String name, ProductType productType, int quantity,
                       BigDecimal unitPrice, BigDecimal lineTotal) {
    }
}
