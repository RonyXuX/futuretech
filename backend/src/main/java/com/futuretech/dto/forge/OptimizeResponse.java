package com.futuretech.dto.forge;

import java.math.BigDecimal;
import java.util.List;

import com.futuretech.entity.Product;
import com.futuretech.entity.enums.ProductType;

/**
 * The budget optimizer's answer.
 *
 * @param suggestions one swap each, best first; every one keeps the build compatible on its own
 * @param optimized   the build with the best swaps combined (checked together), or null if nothing can be saved
 */
public record OptimizeResponse(
        BigDecimal currentTotal,
        List<Suggestion> suggestions,
        OptimizedBuild optimized) {

    public enum Kind {
        /** Cheaper, and the same or a higher performance score. */
        SAME_PERFORMANCE,
        /** A few performance points less for a clear saving. */
        SMALL_CUT,
        /** A bit more money (at most 10% of the budget) for clearly more performance (at least 8 points). */
        WORTH_UPGRADE
    }

    public record PartInfo(Long productId, String name, ProductType productType, BigDecimal price,
                           Integer performanceScore) {

        public static PartInfo from(Product p) {
            return new PartInfo(p.getId(), p.getName(), p.getProductType(), p.getPrice(), p.getPerformanceScore());
        }
    }

    /** scoreChange: the new part's score minus the old one's. saving is negative for WORTH_UPGRADE (the extra cost). */
    public record Suggestion(Kind kind, PartInfo replace, PartInfo with, int quantity, BigDecimal saving,
                             int scoreChange, String reason) {
    }

    public record Line(Long productId, String name, ProductType productType, int quantity, BigDecimal unitPrice) {
    }

    public record OptimizedBuild(List<Line> items, BigDecimal saving, CompatibilityReport report) {
    }
}
