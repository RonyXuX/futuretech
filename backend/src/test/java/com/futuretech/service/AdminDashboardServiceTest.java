package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;

import com.futuretech.dto.admin.AdminDashboardDto;
import com.futuretech.entity.Product;
import com.futuretech.entity.enums.OrderStatus;
import com.futuretech.entity.enums.Role;
import com.futuretech.repository.OrderRepository;
import com.futuretech.repository.ProductRepository;
import com.futuretech.repository.UserRepository;

class AdminDashboardServiceTest {

    // 2026-12-08 15:30 UTC
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-08T15:30:00Z"), ZoneOffset.UTC);
    private final OrderRepository orderRepository = mock(OrderRepository.class);
    private final ProductRepository productRepository = mock(ProductRepository.class);
    private final UserRepository userRepository = mock(UserRepository.class);
    private final AdminDashboardService service =
            new AdminDashboardService(orderRepository, productRepository, userRepository, clock);

    @BeforeEach
    void emptyStore() {
        when(orderRepository.sumSalesSince(any(), any())).thenReturn(totals(0, "0"));
        when(orderRepository.findTopSellersSince(any(), any(), any())).thenReturn(List.of());
        when(productRepository.findByActiveTrueAndStockQuantityLessThanEqual(eq(AdminDashboardService.LOW_STOCK), any()))
                .thenReturn(List.of());
        when(orderRepository.findAll(any(Pageable.class))).thenReturn(Page.empty());
    }

    @Test
    void periodsAreWholeDays_andCancelledOrdersAreLeftOut() {
        when(orderRepository.sumSalesSince(LocalDateTime.parse("2026-12-08T00:00"), OrderStatus.CANCELLED))
                .thenReturn(totals(1, "99.99"));
        when(orderRepository.sumSalesSince(LocalDateTime.parse("2026-12-02T00:00"), OrderStatus.CANCELLED))
                .thenReturn(totals(4, "1200.00"));
        when(orderRepository.sumSalesSince(LocalDateTime.parse("2026-11-09T00:00"), OrderStatus.CANCELLED))
                .thenReturn(totals(9, "5000.50"));

        AdminDashboardDto dashboard = service.getDashboard(true);

        assertThat(dashboard.today()).isEqualTo(new AdminDashboardDto.Sales(1, new BigDecimal("99.99")));
        assertThat(dashboard.last7Days().orders()).isEqualTo(4);
        assertThat(dashboard.last30Days().revenue()).isEqualByComparingTo("5000.50");
    }

    @Test
    void countsAndLists() {
        when(orderRepository.countByStatus(OrderStatus.PLACED)).thenReturn(2L);
        when(productRepository.countByActiveFalse()).thenReturn(5L);
        when(userRepository.countByRole(Role.CUSTOMER)).thenReturn(4L);
        when(orderRepository.findTopSellersSince(eq(LocalDateTime.parse("2026-11-09T00:00")), eq(OrderStatus.CANCELLED),
                any())).thenReturn(List.of(topSeller(7L, "RTX 4070", 3, "1800.00")));
        Product low = new Product();
        low.setId(9L);
        low.setSku("FT-PSU-001");
        low.setName("Corsair RM750e");
        low.setStockQuantity(1);
        when(productRepository.findByActiveTrueAndStockQuantityLessThanEqual(eq(5), any())).thenReturn(List.of(low));

        AdminDashboardDto dashboard = service.getDashboard(true);

        assertThat(dashboard.ordersToShip()).isEqualTo(2);
        assertThat(dashboard.hiddenProducts()).isEqualTo(5);
        assertThat(dashboard.customers()).isEqualTo(4);
        assertThat(dashboard.topProducts()).containsExactly(
                new AdminDashboardDto.TopProduct(7L, "RTX 4070", 3, new BigDecimal("1800.00")));
        assertThat(dashboard.lowStock()).containsExactly(new AdminDashboardDto.LowStock(9L, "FT-PSU-001", "Corsair RM750e", 1));
    }

    @Test
    void forStaff_noMoneyIsShown_butCountsAndListsAre() {
        when(orderRepository.countByStatus(OrderStatus.PLACED)).thenReturn(2L);
        when(orderRepository.findTopSellersSince(any(), eq(OrderStatus.CANCELLED), any()))
                .thenReturn(List.of(topSeller(7L, "RTX 4070", 3, "1800.00")));

        AdminDashboardDto dashboard = service.getDashboard(false);

        assertThat(dashboard.today()).isNull();
        assertThat(dashboard.last7Days()).isNull();
        assertThat(dashboard.last30Days()).isNull();
        assertThat(dashboard.topProducts()).containsExactly(new AdminDashboardDto.TopProduct(7L, "RTX 4070", 3, null));
        assertThat(dashboard.ordersToShip()).isEqualTo(2);
    }

    @Test
    void listsAreShort_andRecentOrdersAreNewestFirst() {
        ArgumentCaptor<Pageable> recent = ArgumentCaptor.forClass(Pageable.class);
        when(orderRepository.findAll(recent.capture())).thenReturn(new PageImpl<>(List.of()));

        service.getDashboard(true);

        assertThat(recent.getValue().getPageSize()).isEqualTo(AdminDashboardService.LIST_SIZE);
        assertThat(recent.getValue().getSort().getOrderFor("createdAt").isDescending()).isTrue();
    }

    private static OrderRepository.SalesTotals totals(long orders, String revenue) {
        return new OrderRepository.SalesTotals() {
            public long getOrders() {
                return orders;
            }

            public BigDecimal getRevenue() {
                return new BigDecimal(revenue);
            }
        };
    }

    private static OrderRepository.TopSellerRow topSeller(Long id, String name, long units, String revenue) {
        return new OrderRepository.TopSellerRow() {
            public Long getProductId() {
                return id;
            }

            public String getName() {
                return name;
            }

            public long getUnitsSold() {
                return units;
            }

            public BigDecimal getRevenue() {
                return new BigDecimal(revenue);
            }
        };
    }
}
