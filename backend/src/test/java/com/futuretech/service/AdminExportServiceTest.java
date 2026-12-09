package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;

import com.futuretech.dto.admin.CsvFile;
import com.futuretech.entity.Category;
import com.futuretech.entity.Order;
import com.futuretech.entity.OrderItem;
import com.futuretech.entity.Product;
import com.futuretech.entity.User;
import com.futuretech.entity.enums.OrderStatus;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.exception.InvalidInputException;
import com.futuretech.repository.OrderRepository;
import com.futuretech.repository.ProductRepository;
import com.futuretech.repository.UserRepository;

class AdminExportServiceTest {

    private final Clock clock = Clock.fixed(Instant.parse("2026-12-09T10:00:00Z"), ZoneOffset.UTC);
    private final OrderRepository orderRepository = mock(OrderRepository.class);
    private final ProductRepository productRepository = mock(ProductRepository.class);
    private final UserRepository userRepository = mock(UserRepository.class);
    private final AdminExportService service =
            new AdminExportService(orderRepository, productRepository, userRepository, mock(SalesReportService.class), clock);

    private static <T> Specification<T> anySpec() {
        return any();
    }

    private static String[] lines(CsvFile file) {
        return new String(file.content(), StandardCharsets.UTF_8).replace("\uFEFF", "").split("\r\n");
    }

    private static User sara() {
        User user = new User();
        user.setId(5L);
        user.setFirstName("Sara");
        user.setLastName("Mansour");
        user.setEmail("sara.mansour@example.com");
        user.setPhone("+961 3 123456");
        user.setPointsBalance(1250);
        user.setCreatedAt(LocalDateTime.parse("2026-11-02T09:15:00"));
        return user;
    }

    private static Product ryzen() {
        Category cpus = new Category();
        cpus.setName("Processors");
        Product product = new Product();
        product.setSku("FT-CPU-001");
        product.setName("AMD Ryzen 5 9600X");
        product.setBrand("AMD");
        product.setCategory(cpus);
        product.setProductType(ProductType.CPU);
        product.setPrice(new BigDecimal("204.99"));
        product.setStockQuantity(3);
        product.setActive(true);
        product.setWarrantyMonths(36);
        product.setPerformanceScore(52);
        return product;
    }

    private static Order order() {
        Order order = new Order();
        order.setId(41L);
        order.setUser(sara());
        order.setStatus(OrderStatus.DELIVERED);
        order.setCreatedAt(LocalDateTime.parse("2026-12-01T18:30:00"));
        order.setDeliveredAt(LocalDateTime.parse("2026-12-04T11:00:00"));
        order.setSubtotalAmount(new BigDecimal("409.98"));
        order.setPointsUsed(500);
        order.setPointsDiscount(new BigDecimal("5.00"));
        order.setTotalAmount(new BigDecimal("404.98"));
        OrderItem item = new OrderItem();
        item.setProduct(ryzen());
        item.setQuantity(2);
        item.setUnitPrice(new BigDecimal("204.99"));
        order.addItem(item);
        return order;
    }

    @Test
    void orders_oneRowPerOrder_withTheMoneyColumns() {
        when(orderRepository.findAll(anySpec(), any(Sort.class))).thenReturn(List.of(order()));

        CsvFile file = service.orders(null, null, null, null);

        assertThat(file.filename()).isEqualTo("futuretech-orders-2026-12-09.csv");
        assertThat(lines(file)).containsExactly(
                "Order,Placed,Status,Customer,Email,Items,Subtotal,Points used,Points discount,Total paid,Delivered",
                "41,2026-12-01 18:30,DELIVERED,Sara Mansour,sara.mansour@example.com,2,409.98,500,5.00,404.98,2026-12-04 11:00");
    }

    @Test
    void salesLines_oneRowPerProductLine_ofTheMatchingOrders() {
        Order order = order();
        when(orderRepository.findAll(anySpec(), any(Sort.class))).thenReturn(List.of(order));
        when(orderRepository.findItemsWithProducts(List.of(41L))).thenReturn(order.getItems());

        CsvFile file = service.salesLines(OrderStatus.DELIVERED, null, LocalDate.parse("2026-12-01"), null);

        assertThat(file.filename()).isEqualTo("futuretech-sales-2026-12-09.csv");
        assertThat(lines(file)).containsExactly(
                "Order,Placed,Status,Customer,SKU,Product,Category,Brand,Quantity,Unit price,Line total",
                "41,2026-12-01 18:30,DELIVERED,Sara Mansour,FT-CPU-001,AMD Ryzen 5 9600X,Processors,AMD,2,204.99,409.98");
    }

    @Test
    void salesLines_noMatchingOrders_onlyTheHeader_andNoItemQuery() {
        when(orderRepository.findAll(anySpec(), any(Sort.class))).thenReturn(List.of());

        assertThat(lines(service.salesLines(null, null, null, null))).hasSize(1);
        verifyNoInteractions(productRepository);
    }

    @Test
    void aStartDateAfterTheEndDate_is400OnFrom() {
        assertThatThrownBy(() -> service.orders(null, null, LocalDate.parse("2026-12-09"), LocalDate.parse("2026-12-01")))
                .isInstanceOf(InvalidInputException.class)
                .extracting("field").isEqualTo("from");
    }

    @Test
    void products_includeStockAndVisibility() {
        when(productRepository.findAll(anySpec(), any(Sort.class))).thenReturn(List.of(ryzen()));

        assertThat(lines(service.products(null, null, null))).containsExactly(
                "SKU,Product,Brand,Category,Type,Price,Stock,Visible in shop,Warranty (months),Performance score",
                "FT-CPU-001,AMD Ryzen 5 9600X,AMD,Processors,CPU,204.99,3,Yes,36,52");
    }

    @Test
    void customers_withTheirTotals_andZeroForCustomersWithoutOrders() {
        User lina = sara();
        lina.setId(6L);
        lina.setFirstName("Lina");
        lina.setLastName("Haddad");
        lina.setEmail("lina@example.com");
        lina.setPhone(null);
        lina.setPointsBalance(0);
        when(userRepository.findAll(anySpec(), any(Sort.class))).thenReturn(List.of(sara(), lina));
        when(orderRepository.sumPerCustomer(OrderStatus.CANCELLED)).thenReturn(List.of(totals(5L, 3, "1210.40")));

        assertThat(lines(service.customers(null))).containsExactly(
                "Customer,Email,Phone,Joined,Points balance,Orders,Total spent",
                // a phone starting with + would be a formula in Excel
                "Sara Mansour,sara.mansour@example.com,'+961 3 123456,2026-11-02,1250,3,1210.40",
                "Lina Haddad,lina@example.com,,2026-11-02,0,0,0");
    }

    private static OrderRepository.CustomerTotals totals(Long userId, long orders, String spent) {
        return new OrderRepository.CustomerTotals() {
            public Long getUserId() {
                return userId;
            }

            public long getOrders() {
                return orders;
            }

            public BigDecimal getSpent() {
                return new BigDecimal(spent);
            }
        };
    }
}
