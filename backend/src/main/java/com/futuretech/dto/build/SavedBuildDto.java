package com.futuretech.dto.build;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.entity.enums.BuildSource;
import com.futuretech.entity.enums.BuildVisibility;
import com.futuretech.entity.enums.ProductType;

/**
 * A saved build with its parts and a fresh compatibility report.
 * The report and its totalPrice only cover parts that are still sold (available = true).
 */
public record SavedBuildDto(Long id, String name, BuildSource source, BuildVisibility visibility, String useCase,
                            BigDecimal budget, LocalDateTime createdAt, List<Line> items, CompatibilityReport report) {

    /**
     * @param unitPrice today's price, not the price when the build was saved
     * @param available false once an admin hides the product: it can't be bought any more
     */
    public record Line(Long productId, String sku, String name, ProductType productType, int quantity,
                       BigDecimal unitPrice, BigDecimal lineTotal, boolean available) {
    }
}
