package com.futuretech.dto.admin;

import java.math.BigDecimal;
import java.util.List;

/**
 * Everything on the admin Overview, in one response. Sales and best sellers leave cancelled orders out
 * (that money was never kept). For staff the money is left out: the three Sales are null, and so is each
 * TopProduct revenue.
 */
public record AdminDashboardDto(
        long ordersToShip,
        long hiddenProducts,
        long customers,
        Sales today,
        Sales last7Days,
        Sales last30Days,
        List<TopProduct> topProducts,
        List<LowStock> lowStock,
        List<AdminOrderSummaryDto> recentOrders) {

    public record Sales(long orders, BigDecimal revenue) {
    }

    /** Best sellers of the last 30 days, by pieces sold. */
    public record TopProduct(Long productId, String name, long unitsSold, BigDecimal revenue) {
    }

    /** Visible products that are about to run out (or have). */
    public record LowStock(Long productId, String sku, String name, int stockQuantity) {
    }
}
