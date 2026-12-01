package com.futuretech.dto.forge;

import java.math.BigDecimal;
import java.util.List;

import com.futuretech.entity.enums.ProductType;

/**
 * Only builds that passed the rule engine and the budget check are in here.
 *
 * @param retried true if the AI's first answer had problems and it was asked once to fix them
 */
public record RecommendationResponse(List<RecommendedBuild> builds, boolean retried) {

    /** report is the same CompatibilityReport the manual builder shows (compatible and complete here). */
    public record RecommendedBuild(String name, String summary, List<Line> items, CompatibilityReport report) {
    }

    public record Line(Long productId, String sku, String name, ProductType productType, int quantity,
                       BigDecimal unitPrice, BigDecimal lineTotal) {
    }
}
