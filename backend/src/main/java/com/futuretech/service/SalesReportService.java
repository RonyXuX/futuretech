package com.futuretech.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.futuretech.dto.admin.SalesReportDto;
import com.futuretech.dto.admin.SalesReportDto.CategoryRow;
import com.futuretech.dto.admin.SalesReportDto.Losses;
import com.futuretech.dto.admin.SalesReportDto.ProductRow;
import com.futuretech.dto.admin.SalesReportDto.Summary;
import com.futuretech.dto.admin.SalesReportDto.TrendPoint;
import com.futuretech.dto.admin.SalesReportDto.UnsoldProduct;
import com.futuretech.entity.Product;
import com.futuretech.entity.enums.OrderStatus;
import com.futuretech.entity.enums.Role;
import com.futuretech.exception.InvalidInputException;
import com.futuretech.repository.OrderRepository;
import com.futuretech.repository.OrderRepository.ReportOrderRow;
import com.futuretech.repository.OrderRepository.ReportProductRow;
import com.futuretech.repository.OrderRepository.SalesTotals;
import com.futuretech.repository.ProductRepository;
import com.futuretech.repository.UserRepository;

/**
 * The admin's sales report: profit = what customers paid - what the goods cost (order_items.unit_cost, copied at
 * checkout). Each period is compared with the one just before it, of the same length. The database does the sums
 * (a few GROUP BY queries); this class only combines them and writes the insights, with plain rules (no AI).
 */
@Service
public class SalesReportService {

    static final int DEFAULT_DAYS = 30;
    static final int MAX_DAYS = 3660;
    /** Up to two months the trend shows days; longer periods show weeks. */
    static final int DAILY_UP_TO_DAYS = 62;
    static final int TOP = 10;
    static final int WEAK = 5;
    /** A category whose share of sales is this many points above its share of profit gets an insight. */
    static final double SHARE_GAP = 10.0;

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private final OrderRepository orderRepository;
    private final ProductRepository productRepository;
    private final UserRepository userRepository;
    private final Clock clock;

    public SalesReportService(OrderRepository orderRepository, ProductRepository productRepository,
                              UserRepository userRepository, Clock clock) {
        this.orderRepository = orderRepository;
        this.productRepository = productRepository;
        this.userRepository = userRepository;
        this.clock = clock;
    }

    /** from/to are days placed, both included. Missing: to = today, from = the 30 days up to `to`. */
    @Transactional(readOnly = true)
    public SalesReportDto report(LocalDate from, LocalDate to) {
        LocalDate end = to != null ? to : LocalDate.now(clock);
        LocalDate start = from != null ? from : end.minusDays(DEFAULT_DAYS - 1L);
        if (start.isAfter(end)) {
            throw new InvalidInputException("from", "The start date must be on or before the end date.");
        }
        long days = ChronoUnit.DAYS.between(start, end) + 1;
        if (days > MAX_DAYS) {
            throw new InvalidInputException("from", "A report can cover at most 10 years.");
        }
        LocalDate previousEnd = start.minusDays(1);
        LocalDate previousStart = previousEnd.minusDays(days - 1);

        List<ReportOrderRow> orders = ordersBetween(start, end);
        Summary current = summarize(orders);
        Summary previous = summarize(ordersBetween(previousStart, previousEnd));
        List<ReportProductRow> sold = orderRepository.findReportProducts(start.atStartOfDay(),
                end.plusDays(1).atStartOfDay(), OrderStatus.CANCELLED);

        Losses losses = losses(start, end, current, sold);
        List<CategoryRow> categories = categories(sold);
        List<ProductRow> products = sold.stream().map(SalesReportService::productRow).toList();
        List<ProductRow> top = products.stream()
                .sorted(Comparator.comparing(ProductRow::profit).reversed().thenComparing(ProductRow::name))
                .limit(TOP).toList();
        List<UnsoldProduct> unsold = unsold(sold);
        BigDecimal unsoldValue = unsold.stream().map(UnsoldProduct::stockValue).reduce(BigDecimal.ZERO, BigDecimal::add);
        boolean daily = days <= DAILY_UP_TO_DAYS;

        return new SalesReportDto(start, end, previousStart, previousEnd, current, previous, losses, categories, top,
                lowMarginBestSellers(products), unsold.stream().limit(TOP).toList(), unsoldValue,
                daily ? "DAY" : "WEEK", trend(orders, start, end, daily),
                insights(days, current, previous, losses, categories, top, unsold, unsoldValue));
    }

    private List<ReportOrderRow> ordersBetween(LocalDate from, LocalDate to) {
        return orderRepository.findReportOrders(from.atStartOfDay(), to.plusDays(1).atStartOfDay(), OrderStatus.CANCELLED);
    }

    static Summary summarize(List<ReportOrderRow> orders) {
        BigDecimal sales = sum(orders, ReportOrderRow::getSubtotal);
        BigDecimal discounts = sum(orders, ReportOrderRow::getPointsDiscount);
        BigDecimal paid = sum(orders, ReportOrderRow::getPaid);
        BigDecimal cost = sum(orders, ReportOrderRow::getCost);
        BigDecimal profit = paid.subtract(cost);
        long units = orders.stream().mapToLong(ReportOrderRow::getUnits).sum();
        BigDecimal average = orders.isEmpty() ? money(BigDecimal.ZERO)
                : paid.divide(BigDecimal.valueOf(orders.size()), 2, RoundingMode.HALF_UP);
        return new Summary(orders.size(), units, money(sales), money(discounts), money(paid), money(cost), money(profit),
                percent(profit, paid), average);
    }

    private Losses losses(LocalDate start, LocalDate end, Summary current, List<ReportProductRow> sold) {
        SalesTotals cancelled = orderRepository.sumByStatus(start.atStartOfDay(), end.plusDays(1).atStartOfDay(),
                OrderStatus.CANCELLED);
        List<ReportProductRow> belowCost = sold.stream().filter((p) -> p.getRevenue().compareTo(p.getCost()) < 0).toList();
        BigDecimal belowCostLoss = sum(belowCost, (p) -> p.getCost().subtract(p.getRevenue()));
        long pointsOwed = userRepository.sumPointsBalance(Role.CUSTOMER);
        return new Losses(current.pointsDiscounts(), cancelled.getOrders(), money(cancelled.getRevenue()),
                belowCost.size(), money(belowCostLoss), pointsOwed,
                money(BigDecimal.valueOf(pointsOwed).divide(BigDecimal.valueOf(PointsService.POINTS_PER_DOLLAR))));
    }

    /** Biggest sales first. Shares are of all items sold (before points discounts). */
    static List<CategoryRow> categories(List<ReportProductRow> sold) {
        Map<String, List<ReportProductRow>> byCategory = sold.stream()
                .collect(Collectors.groupingBy(ReportProductRow::getCategory, LinkedHashMap::new, Collectors.toList()));
        BigDecimal totalRevenue = sum(sold, ReportProductRow::getRevenue);
        BigDecimal totalProfit = sum(sold, (p) -> p.getRevenue().subtract(p.getCost()));
        List<CategoryRow> rows = new ArrayList<>();
        byCategory.forEach((category, products) -> {
            BigDecimal revenue = sum(products, ReportProductRow::getRevenue);
            BigDecimal profit = revenue.subtract(sum(products, ReportProductRow::getCost));
            long units = products.stream().mapToLong(ReportProductRow::getUnits).sum();
            rows.add(new CategoryRow(category, units, money(revenue), money(profit), percent(profit, revenue),
                    share(revenue, totalRevenue), totalProfit.signum() > 0 ? share(profit, totalProfit) : 0.0));
        });
        rows.sort(Comparator.comparing(CategoryRow::revenue).reversed().thenComparing(CategoryRow::category));
        return rows;
    }

    private static ProductRow productRow(ReportProductRow p) {
        BigDecimal profit = p.getRevenue().subtract(p.getCost());
        return new ProductRow(p.getProductId(), p.getSku(), p.getName(), p.getCategory(), p.getUnits(),
                money(p.getRevenue()), money(profit), percent(profit, p.getRevenue()));
    }

    /** Among the 10 best sellers (pieces), those earning less than the store's average margin: worth a price check. */
    static List<ProductRow> lowMarginBestSellers(List<ProductRow> products) {
        BigDecimal revenue = sum(products, ProductRow::revenue);
        Double average = percent(sum(products, ProductRow::profit), revenue);
        if (average == null) {
            return List.of();
        }
        return products.stream()
                .sorted(Comparator.comparingLong(ProductRow::unitsSold).reversed().thenComparing(ProductRow::name))
                .limit(TOP)
                .filter((p) -> p.marginPercent() != null && p.marginPercent() < average)
                .sorted(Comparator.comparing(ProductRow::marginPercent))
                .limit(WEAK)
                .toList();
    }

    /** Visible products with stock that sold nothing in the period, most money tied up first (stock x cost). */
    private List<UnsoldProduct> unsold(List<ReportProductRow> sold) {
        Set<Long> soldIds = sold.stream().map(ReportProductRow::getProductId).collect(Collectors.toSet());
        return productRepository.findByActiveTrueAndStockQuantityGreaterThan(0).stream()
                .filter((p) -> !soldIds.contains(p.getId()))
                .map(SalesReportService::unsoldProduct)
                .sorted(Comparator.comparing(UnsoldProduct::stockValue).reversed().thenComparing(UnsoldProduct::name))
                .toList();
    }

    private static UnsoldProduct unsoldProduct(Product p) {
        return new UnsoldProduct(p.getId(), p.getSku(), p.getName(), p.getStockQuantity(),
                money(p.getCostPrice().multiply(BigDecimal.valueOf(p.getStockQuantity()))));
    }

    /** Every day (or week) of the period, also the empty ones, so a chart shows the quiet days as zero. */
    static List<TrendPoint> trend(List<ReportOrderRow> orders, LocalDate start, LocalDate end, boolean daily) {
        Map<LocalDate, TrendPoint> points = new LinkedHashMap<>();
        LocalDate first = daily ? start : start.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        for (LocalDate day = first; !day.isAfter(end); day = day.plusDays(daily ? 1 : 7)) {
            points.put(day, new TrendPoint(day, 0, BigDecimal.ZERO, BigDecimal.ZERO));
        }
        for (ReportOrderRow order : orders) {
            LocalDate day = order.getCreatedAt().toLocalDate();
            LocalDate key = daily ? day : day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            points.computeIfPresent(key, (k, p) -> new TrendPoint(k, p.orders() + 1, p.revenue().add(order.getPaid()),
                    p.profit().add(order.getPaid()).subtract(order.getCost())));
        }
        return points.values().stream()
                .map((p) -> new TrendPoint(p.start(), p.orders(), money(p.revenue()), money(p.profit()))).toList();
    }

    /** Short sentences an owner can act on, computed from the numbers above (rules, not AI). */
    static List<String> insights(long days, Summary current, Summary previous, Losses losses, List<CategoryRow> categories,
                                 List<ProductRow> top, List<UnsoldProduct> unsold, BigDecimal unsoldValue) {
        List<String> out = new ArrayList<>();
        String span = days == 1 ? "the previous day" : "the previous " + days + " days";
        if (current.orders() == 0) {
            out.add("No sales in this period.");
        } else {
            if (previous.netRevenue().signum() > 0) {
                out.add(change("Sales are", current.netRevenue(), previous.netRevenue(), span));
            } else {
                out.add("No sales in " + span + ", so there is nothing to compare with yet.");
            }
            if (previous.grossProfit().signum() > 0) {
                out.add(change("Profit is", current.grossProfit(), previous.grossProfit(), span));
            }
            categories.stream()
                    .filter((c) -> c.revenueShare() - c.profitShare() >= SHARE_GAP)
                    .max(Comparator.comparingDouble((CategoryRow c) -> c.revenueShare() - c.profitShare()))
                    .ifPresent((c) -> out.add(String.format(Locale.US,
                            "%s bring %.1f%% of sales but only %.1f%% of profit (margin %.1f%%).",
                            c.category(), c.revenueShare(), c.profitShare(), c.marginPercent())));
            if (categories.size() > 1) {
                categories.stream().filter((c) -> c.marginPercent() != null)
                        .max(Comparator.comparingDouble(CategoryRow::marginPercent))
                        .ifPresent((c) -> out.add(String.format(Locale.US,
                                "%s have the best margin (%.1f%%): selling more of them raises profit fastest.",
                                c.category(), c.marginPercent())));
            }
            if (!top.isEmpty()) {
                ProductRow best = top.getFirst();
                out.add(String.format(Locale.US, "Best earner: %s, %s profit from %d sold.", best.name(),
                        dollars(best.profit()), best.unitsSold()));
            }
            if (losses.pointsDiscounts().signum() > 0) {
                out.add(String.format(Locale.US, "Points discounts cost %s (%.1f%% of sales).",
                        dollars(losses.pointsDiscounts()), percent(losses.pointsDiscounts(), current.salesRevenue())));
            }
        }
        if (losses.cancelledOrders() > 0) {
            double rate = 100.0 * losses.cancelledOrders() / (losses.cancelledOrders() + current.orders());
            out.add(String.format(Locale.US, "%d %s cancelled: %s of sales lost (%.1f%% of orders).",
                    losses.cancelledOrders(), losses.cancelledOrders() == 1 ? "order was" : "orders were",
                    dollars(losses.cancelledRevenue()), rate));
        }
        if (losses.belowCostProducts() > 0) {
            out.add(String.format(Locale.US, "%d %s sold below cost, losing %s: check the price or the cost.",
                    losses.belowCostProducts(), losses.belowCostProducts() == 1 ? "product was" : "products were",
                    dollars(losses.belowCostLoss())));
        }
        if (!unsold.isEmpty()) {
            out.add(String.format(Locale.US, "%d %s in stock didn't sell: %s of stock (at cost) is waiting on the shelves.",
                    unsold.size(), unsold.size() == 1 ? "product" : "products", dollars(unsoldValue)));
        }
        if (losses.pointsOwed() > 0) {
            out.add(String.format(Locale.US, "Customers hold %,d points: %s of future discounts the store owes.",
                    losses.pointsOwed(), dollars(losses.pointsOwedValue())));
        }
        return out;
    }

    /** "Sales are up 18.0% on the previous 30 days ($1,200.00 vs $1,016.95)." */
    private static String change(String subjectAndVerb, BigDecimal now, BigDecimal before, String span) {
        double percent = percent(now.subtract(before), before);
        String direction = percent > 0 ? String.format(Locale.US, "up %.1f%%", percent)
                : percent < 0 ? String.format(Locale.US, "down %.1f%%", -percent) : "unchanged";
        return String.format(Locale.US, "%s %s on %s (%s vs %s).", subjectAndVerb, direction, span, dollars(now),
                dollars(before));
    }

    // ---------- small number helpers ----------

    private static <T> BigDecimal sum(List<T> rows, Function<T, BigDecimal> value) {
        return rows.stream().map(value).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static BigDecimal money(BigDecimal value) {
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    /** part / whole as a percentage with 1 decimal; null when whole is 0 (nothing sold: no margin). */
    static Double percent(BigDecimal part, BigDecimal whole) {
        return whole.signum() == 0 ? null
                : part.multiply(HUNDRED).divide(whole, 1, RoundingMode.HALF_UP).doubleValue();
    }

    private static double share(BigDecimal part, BigDecimal whole) {
        Double value = percent(part, whole);
        return value == null ? 0.0 : value;
    }

    static String dollars(BigDecimal amount) {
        return String.format(Locale.US, "$%,.2f", amount);
    }
}
