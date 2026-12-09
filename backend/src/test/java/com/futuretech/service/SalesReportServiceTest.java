package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.futuretech.dto.admin.SalesReportDto;
import com.futuretech.dto.admin.SalesReportDto.CategoryRow;
import com.futuretech.dto.admin.SalesReportDto.TrendPoint;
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

class SalesReportServiceTest {

    // Wednesday 9 December 2026
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-09T10:00:00Z"), ZoneOffset.UTC);
    private final OrderRepository orderRepository = mock(OrderRepository.class);
    private final ProductRepository productRepository = mock(ProductRepository.class);
    private final UserRepository userRepository = mock(UserRepository.class);
    private final SalesReportService service =
            new SalesReportService(orderRepository, productRepository, userRepository, clock);

    // the default period: 30 days up to today, and the 30 days before it
    private static final LocalDateTime FROM = LocalDateTime.parse("2026-11-10T00:00");
    private static final LocalDateTime BEFORE = LocalDateTime.parse("2026-12-10T00:00");
    private static final LocalDateTime PREVIOUS_FROM = LocalDateTime.parse("2026-10-11T00:00");

    @BeforeEach
    void emptyStore() {
        when(orderRepository.findReportOrders(any(), any(), any())).thenReturn(List.of());
        when(orderRepository.findReportProducts(any(), any(), any())).thenReturn(List.of());
        when(orderRepository.sumByStatus(any(), any(), eq(OrderStatus.CANCELLED))).thenReturn(totals(0, "0"));
        when(productRepository.findByActiveTrueAndStockQuantityGreaterThan(0)).thenReturn(List.of());
    }

    @Test
    void theSummary_profitIsWhatWasPaidMinusTheCostOfTheGoods() {
        when(orderRepository.findReportOrders(FROM, BEFORE, OrderStatus.CANCELLED)).thenReturn(List.of(
                order("2026-12-01T10:00", "1000.00", "10.00", "990.00", "850.00", 3),
                order("2026-12-08T18:30", "200.00", "0.00", "200.00", "120.00", 2)));

        SalesReportDto report = service.report(null, null);

        assertThat(report.from()).isEqualTo(LocalDate.parse("2026-11-10"));
        assertThat(report.to()).isEqualTo(LocalDate.parse("2026-12-09"));
        assertThat(report.previousFrom()).isEqualTo(LocalDate.parse("2026-10-11"));
        assertThat(report.previousTo()).isEqualTo(LocalDate.parse("2026-11-09"));
        var s = report.current();
        assertThat(s.orders()).isEqualTo(2);
        assertThat(s.unitsSold()).isEqualTo(5);
        assertThat(s.salesRevenue()).isEqualByComparingTo("1200.00");
        assertThat(s.pointsDiscounts()).isEqualByComparingTo("10.00");
        assertThat(s.netRevenue()).isEqualByComparingTo("1190.00");
        assertThat(s.costOfGoods()).isEqualByComparingTo("970.00");
        assertThat(s.grossProfit()).isEqualByComparingTo("220.00");
        assertThat(s.marginPercent()).isEqualTo(18.5);   // 220 / 1190
        assertThat(s.averageOrderValue()).isEqualByComparingTo("595.00");
        // nothing sold before: no margin to show, and nothing to compare with
        assertThat(report.previous().marginPercent()).isNull();
        assertThat(report.insights()).contains("No sales in the previous 30 days, so there is nothing to compare with yet.");
    }

    @Test
    void comparesWithThePreviousPeriodOfTheSameLength() {
        when(orderRepository.findReportOrders(FROM, BEFORE, OrderStatus.CANCELLED))
                .thenReturn(List.of(order("2026-12-01T10:00", "1180.00", "0", "1180.00", "1000.00", 1)));
        when(orderRepository.findReportOrders(PREVIOUS_FROM, FROM, OrderStatus.CANCELLED))
                .thenReturn(List.of(order("2026-11-01T10:00", "1000.00", "0", "1000.00", "800.00", 1)));

        assertThat(service.report(null, null).insights()).startsWith(
                "Sales are up 18.0% on the previous 30 days ($1,180.00 vs $1,000.00).",
                "Profit is down 10.0% on the previous 30 days ($180.00 vs $200.00).");
    }

    @Test
    void categories_showWhereTheMoneyIsReallyMade() {
        when(orderRepository.findReportOrders(FROM, BEFORE, OrderStatus.CANCELLED))
                .thenReturn(List.of(order("2026-12-01T10:00", "1100.00", "0", "1100.00", "945.00", 3)));
        when(orderRepository.findReportProducts(FROM, BEFORE, OrderStatus.CANCELLED)).thenReturn(List.of(
                product(1L, "RTX 5070", "Graphics Cards", 1, "1000.00", "890.00"),
                product(2L, "Thermal paste", "Accessories", 2, "100.00", "55.00")));

        SalesReportDto report = service.report(null, null);

        assertThat(report.categories()).extracting(CategoryRow::category).containsExactly("Graphics Cards", "Accessories");
        CategoryRow gpus = report.categories().getFirst();
        assertThat(gpus.profit()).isEqualByComparingTo("110.00");
        assertThat(gpus.marginPercent()).isEqualTo(11.0);
        assertThat(gpus.revenueShare()).isEqualTo(90.9);   // 1000 / 1100
        assertThat(gpus.profitShare()).isEqualTo(71.0);    // 110 / 155
        assertThat(report.topProducts().getFirst().name()).isEqualTo("RTX 5070");
        assertThat(report.insights()).contains(
                "Graphics Cards bring 90.9% of sales but only 71.0% of profit (margin 11.0%).",
                "Accessories have the best margin (45.0%): selling more of them raises profit fastest.",
                "Best earner: RTX 5070, $110.00 profit from 1 sold.");
    }

    @Test
    void lowMarginBestSellers_areTheBestSellersBelowTheAverageMargin() {
        when(orderRepository.findReportProducts(FROM, BEFORE, OrderStatus.CANCELLED)).thenReturn(List.of(
                product(1L, "Cheap CPU", "Processors", 9, "900.00", "828.00"),   // 8%
                product(2L, "Mouse pad", "Accessories", 5, "100.00", "55.00"),   // 45%
                product(3L, "Rare GPU", "Graphics Cards", 1, "500.00", "450.00")));  // 10%, average is 11.4%

        assertThat(service.report(null, null).lowMarginBestSellers())
                .extracting(SalesReportDto.ProductRow::name).containsExactly("Cheap CPU", "Rare GPU");
    }

    @Test
    void losses_cancellationsBelowCostSalesUnsoldStockAndPointsOwed() {
        when(orderRepository.findReportOrders(FROM, BEFORE, OrderStatus.CANCELLED))
                .thenReturn(List.of(order("2026-12-01T10:00", "300.00", "5.00", "295.00", "320.00", 1)));
        when(orderRepository.findReportProducts(FROM, BEFORE, OrderStatus.CANCELLED))
                .thenReturn(List.of(product(1L, "Clearance SSD", "Storage", 1, "300.00", "320.00")));
        when(orderRepository.sumByStatus(FROM, BEFORE, OrderStatus.CANCELLED)).thenReturn(totals(1, "699.99"));
        when(productRepository.findByActiveTrueAndStockQuantityGreaterThan(0))
                .thenReturn(List.of(stocked(1L, "Clearance SSD", 4, "320.00"), stocked(2L, "Big case", 3, "80.00")));
        when(userRepository.sumPointsBalance(Role.CUSTOMER)).thenReturn(12_345L);

        SalesReportDto report = service.report(null, null);

        var l = report.losses();
        assertThat(l.pointsDiscounts()).isEqualByComparingTo("5.00");
        assertThat(l.cancelledOrders()).isEqualTo(1);
        assertThat(l.cancelledRevenue()).isEqualByComparingTo("699.99");
        assertThat(l.belowCostProducts()).isEqualTo(1);
        assertThat(l.belowCostLoss()).isEqualByComparingTo("20.00");
        assertThat(l.pointsOwedValue()).isEqualByComparingTo("123.45");
        // the SSD sold, so only the case waits on the shelf: 3 x $80
        assertThat(report.unsold()).extracting(SalesReportDto.UnsoldProduct::name).containsExactly("Big case");
        assertThat(report.unsoldStockValue()).isEqualByComparingTo("240.00");
        assertThat(report.insights()).contains(
                "Points discounts cost $5.00 (1.7% of sales).",
                "1 order was cancelled: $699.99 of sales lost (50.0% of orders).",
                "1 product was sold below cost, losing $20.00: check the price or the cost.",
                "1 product in stock didn't sell: $240.00 of stock (at cost) is waiting on the shelves.",
                "Customers hold 12,345 points: $123.45 of future discounts the store owes.");
    }

    @Test
    void theTrend_hasEveryDay_alsoTheQuietOnes() {
        when(orderRepository.findReportOrders(any(), any(), any())).thenReturn(List.of());
        when(orderRepository.findReportOrders(LocalDateTime.parse("2026-12-07T00:00"), BEFORE, OrderStatus.CANCELLED))
                .thenReturn(List.of(order("2026-12-08T09:00", "100.00", "0", "100.00", "70.00", 1),
                        order("2026-12-08T17:00", "50.00", "0", "50.00", "40.00", 1)));

        SalesReportDto report = service.report(LocalDate.parse("2026-12-07"), LocalDate.parse("2026-12-09"));

        assertThat(report.trendBucket()).isEqualTo("DAY");
        assertThat(report.trend()).extracting(TrendPoint::orders).containsExactly(0L, 2L, 0L);
        assertThat(report.trend().get(1).revenue()).isEqualByComparingTo("150.00");
        assertThat(report.trend().get(1).profit()).isEqualByComparingTo("40.00");
    }

    @Test
    void longPeriods_showWeeksStartingOnMonday() {
        List<TrendPoint> weeks = SalesReportService.trend(
                List.of(order("2026-12-09T09:00", "100.00", "0", "100.00", "70.00", 1)),
                LocalDate.parse("2026-11-01"), LocalDate.parse("2026-12-09"), false);

        // 1 Nov 2026 is a Sunday: its week started on Monday 26 Oct
        assertThat(weeks.getFirst().start()).isEqualTo(LocalDate.parse("2026-10-26"));
        assertThat(weeks.getLast().start()).isEqualTo(LocalDate.parse("2026-12-07"));
        assertThat(weeks.getLast().orders()).isEqualTo(1);
    }

    @Test
    void aStartAfterTheEnd_orMoreThanTenYears_is400OnFrom() {
        assertThatThrownBy(() -> service.report(LocalDate.parse("2026-12-09"), LocalDate.parse("2026-12-01")))
                .isInstanceOf(InvalidInputException.class).extracting("field").isEqualTo("from");
        assertThatThrownBy(() -> service.report(LocalDate.parse("2000-01-01"), LocalDate.parse("2026-12-01")))
                .isInstanceOf(InvalidInputException.class).hasMessageContaining("10 years");
    }

    @Test
    void noSales_saysSo() {
        assertThat(service.report(null, null).insights()).containsExactly("No sales in this period.");
    }

    // ---------- helpers ----------

    private static ReportOrderRow order(String createdAt, String subtotal, String discount, String paid, String cost,
                                        long units) {
        return new ReportOrderRow() {
            public LocalDateTime getCreatedAt() {
                return LocalDateTime.parse(createdAt);
            }

            public BigDecimal getSubtotal() {
                return new BigDecimal(subtotal);
            }

            public BigDecimal getPointsDiscount() {
                return new BigDecimal(discount);
            }

            public BigDecimal getPaid() {
                return new BigDecimal(paid);
            }

            public BigDecimal getCost() {
                return new BigDecimal(cost);
            }

            public long getUnits() {
                return units;
            }
        };
    }

    private static ReportProductRow product(Long id, String name, String category, long units, String revenue, String cost) {
        return new ReportProductRow() {
            public Long getProductId() {
                return id;
            }

            public String getSku() {
                return "FT-" + id;
            }

            public String getName() {
                return name;
            }

            public String getCategory() {
                return category;
            }

            public long getUnits() {
                return units;
            }

            public BigDecimal getRevenue() {
                return new BigDecimal(revenue);
            }

            public BigDecimal getCost() {
                return new BigDecimal(cost);
            }
        };
    }

    private static SalesTotals totals(long orders, String revenue) {
        return new SalesTotals() {
            public long getOrders() {
                return orders;
            }

            public BigDecimal getRevenue() {
                return new BigDecimal(revenue);
            }
        };
    }

    private static Product stocked(Long id, String name, int stock, String cost) {
        Product p = new Product();
        p.setId(id);
        p.setSku("FT-" + id);
        p.setName(name);
        p.setStockQuantity(stock);
        p.setCostPrice(new BigDecimal(cost));
        return p;
    }
}
