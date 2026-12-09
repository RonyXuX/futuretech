package com.futuretech.dto.admin;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * GET /api/admin/reports/sales: the period's sales, profit and losses, compared with the period just before it.
 * Money is in dollars (2 decimals), percentages have 1 decimal. Cancelled orders are never counted as sales.
 */
public record SalesReportDto(
        LocalDate from,
        LocalDate to,
        LocalDate previousFrom,
        LocalDate previousTo,
        Summary current,
        Summary previous,
        Losses losses,
        List<CategoryRow> categories,
        List<ProductRow> topProducts,
        List<ProductRow> lowMarginBestSellers,
        List<UnsoldProduct> unsold,
        BigDecimal unsoldStockValue,
        String trendBucket,
        List<TrendPoint> trend,
        List<String> insights) {

    /**
     * @param salesRevenue the items at their checkout prices
     * @param netRevenue   what customers paid: salesRevenue - pointsDiscounts
     * @param grossProfit  netRevenue - costOfGoods
     * @param marginPercent grossProfit / netRevenue (null when nothing was sold)
     */
    public record Summary(long orders, long unitsSold, BigDecimal salesRevenue, BigDecimal pointsDiscounts,
                          BigDecimal netRevenue, BigDecimal costOfGoods, BigDecimal grossProfit, Double marginPercent,
                          BigDecimal averageOrderValue) {
    }

    /**
     * @param pointsOwedValue every customer's points balance today, in dollars: a debt the store will pay in discounts
     */
    public record Losses(BigDecimal pointsDiscounts, long cancelledOrders, BigDecimal cancelledRevenue,
                         long belowCostProducts, BigDecimal belowCostLoss, long pointsOwed, BigDecimal pointsOwedValue) {
    }

    /** Profit here is before points discounts (a discount belongs to a whole order, not to one category). */
    public record CategoryRow(String category, long unitsSold, BigDecimal revenue, BigDecimal profit, Double marginPercent,
                              double revenueShare, double profitShare) {
    }

    public record ProductRow(Long productId, String sku, String name, String category, long unitsSold,
                             BigDecimal revenue, BigDecimal profit, Double marginPercent) {
    }

    /** In stock and visible, but not one sold in the period: money waiting on the shelf (valued at cost). */
    public record UnsoldProduct(Long productId, String sku, String name, int stock, BigDecimal stockValue) {
    }

    /** One day or week (trendBucket DAY / WEEK, a week starts on Monday). */
    public record TrendPoint(LocalDate start, long orders, BigDecimal revenue, BigDecimal profit) {
    }
}
