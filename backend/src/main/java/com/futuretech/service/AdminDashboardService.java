package com.futuretech.service;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.futuretech.dto.admin.AdminDashboardDto;
import com.futuretech.dto.admin.AdminDashboardDto.LowStock;
import com.futuretech.dto.admin.AdminDashboardDto.Sales;
import com.futuretech.dto.admin.AdminDashboardDto.TopProduct;
import com.futuretech.dto.admin.AdminOrderSummaryDto;
import com.futuretech.entity.enums.OrderStatus;
import com.futuretech.entity.enums.Role;
import com.futuretech.repository.OrderRepository;
import com.futuretech.repository.ProductRepository;
import com.futuretech.repository.UserRepository;

/** The numbers on the admin Overview. Read only; a handful of small queries. */
@Service
public class AdminDashboardService {

    /** "Low stock" = this many or fewer left (the product page says "only N left" from the same number). */
    public static final int LOW_STOCK = 5;
    static final int LIST_SIZE = 5;
    static final int LOW_STOCK_LIST_SIZE = 10;

    private final OrderRepository orderRepository;
    private final ProductRepository productRepository;
    private final UserRepository userRepository;
    private final Clock clock;

    public AdminDashboardService(OrderRepository orderRepository, ProductRepository productRepository,
                                 UserRepository userRepository, Clock clock) {
        this.orderRepository = orderRepository;
        this.productRepository = productRepository;
        this.userRepository = userRepository;
        this.clock = clock;
    }

    /** withSales = false (staff): no revenue anywhere, sales periods null; counts and lists stay. */
    @Transactional(readOnly = true)
    public AdminDashboardDto getDashboard(boolean withSales) {
        LocalDateTime startOfToday = LocalDate.now(clock).atStartOfDay();
        // "last 7 days" = today and the 6 days before it, so the three periods are whole days
        LocalDateTime start7 = startOfToday.minusDays(6);
        LocalDateTime start30 = startOfToday.minusDays(29);

        List<TopProduct> topProducts = orderRepository
                .findTopSellersSince(start30, OrderStatus.CANCELLED, PageRequest.of(0, LIST_SIZE)).stream()
                .map(r -> new TopProduct(r.getProductId(), r.getName(), r.getUnitsSold(), withSales ? r.getRevenue() : null))
                .toList();

        List<LowStock> lowStock = productRepository
                .findByActiveTrueAndStockQuantityLessThanEqual(LOW_STOCK,
                        PageRequest.of(0, LOW_STOCK_LIST_SIZE, Sort.by("stockQuantity", "name")))
                .stream()
                .map(p -> new LowStock(p.getId(), p.getSku(), p.getName(), p.getStockQuantity()))
                .toList();

        List<AdminOrderSummaryDto> recentOrders = orderRepository
                .findAll(PageRequest.of(0, LIST_SIZE, Sort.by(Sort.Direction.DESC, "createdAt", "id")))
                .map(AdminOrderSummaryDto::from)
                .getContent();

        return new AdminDashboardDto(
                orderRepository.countByStatus(OrderStatus.PLACED),
                productRepository.countByActiveFalse(),
                userRepository.countByRole(Role.CUSTOMER),
                withSales ? salesSince(startOfToday) : null,
                withSales ? salesSince(start7) : null,
                withSales ? salesSince(start30) : null,
                topProducts, lowStock, recentOrders);
    }

    private Sales salesSince(LocalDateTime from) {
        OrderRepository.SalesTotals totals = orderRepository.sumSalesSince(from, OrderStatus.CANCELLED);
        return new Sales(totals.getOrders(), totals.getRevenue());
    }
}
