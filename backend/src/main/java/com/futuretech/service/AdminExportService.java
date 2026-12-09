package com.futuretech.service;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.futuretech.dto.ProductFilter;
import com.futuretech.dto.admin.CsvFile;
import com.futuretech.entity.Order;
import com.futuretech.entity.OrderItem;
import com.futuretech.entity.Product;
import com.futuretech.entity.User;
import com.futuretech.entity.enums.OrderStatus;
import com.futuretech.exception.InvalidInputException;
import com.futuretech.repository.OrderRepository;
import com.futuretech.repository.OrderSpecifications;
import com.futuretech.repository.ProductRepository;
import com.futuretech.repository.ProductSpecifications;
import com.futuretech.repository.UserRepository;
import com.futuretech.repository.UserSpecifications;

/**
 * The admin's CSV downloads. Each one takes the same filters as its admin list, but returns every matching row
 * (not a page). Never exported: passwords, tokens, card details, shipping addresses.
 */
@Service
public class AdminExportService {

    private static final Sort NEWEST_FIRST = Sort.by(Sort.Direction.DESC, "createdAt", "id");
    // IN lists stay well below the database's parameter limit
    private static final int ORDER_IDS_PER_QUERY = 1000;

    private final OrderRepository orderRepository;
    private final ProductRepository productRepository;
    private final UserRepository userRepository;
    private final Clock clock;

    public AdminExportService(OrderRepository orderRepository, ProductRepository productRepository,
                              UserRepository userRepository, Clock clock) {
        this.orderRepository = orderRepository;
        this.productRepository = productRepository;
        this.userRepository = userRepository;
        this.clock = clock;
    }

    /** One row per order. Same filters as the admin order list, plus the days it was placed. */
    @Transactional(readOnly = true)
    public CsvFile orders(OrderStatus status, String search, LocalDate from, LocalDate to) {
        CsvWriter csv = new CsvWriter().row("Order", "Placed", "Status", "Customer", "Email", "Items",
                "Subtotal", "Points used", "Points discount", "Total paid", "Delivered");
        for (Order order : findOrders(status, search, from, to)) {
            int pieces = order.getItems().stream().mapToInt(OrderItem::getQuantity).sum();
            csv.row(order.getId(), order.getCreatedAt(), order.getStatus().name(), fullName(order.getUser()),
                    order.getUser().getEmail(), pieces, order.getSubtotalAmount(), order.getPointsUsed(),
                    order.getPointsDiscount(), order.getTotalAmount(), order.getDeliveredAt());
        }
        return file("orders", csv);
    }

    /** One row per product line of each matching order: what sold, how many, for how much. */
    @Transactional(readOnly = true)
    public CsvFile salesLines(OrderStatus status, String search, LocalDate from, LocalDate to) {
        CsvWriter csv = new CsvWriter().row("Order", "Placed", "Status", "Customer", "SKU", "Product", "Category",
                "Brand", "Quantity", "Unit price", "Line total");
        List<Long> orderIds = findOrders(status, search, from, to).stream().map(Order::getId).toList();
        for (int start = 0; start < orderIds.size(); start += ORDER_IDS_PER_QUERY) {
            List<Long> chunk = orderIds.subList(start, Math.min(start + ORDER_IDS_PER_QUERY, orderIds.size()));
            for (OrderItem item : orderRepository.findItemsWithProducts(chunk)) {
                Order order = item.getOrder();
                Product product = item.getProduct();
                csv.row(order.getId(), order.getCreatedAt(), order.getStatus().name(), fullName(order.getUser()),
                        product.getSku(), product.getName(), product.getCategory().getName(), product.getBrand(),
                        item.getQuantity(), item.getUnitPrice(), item.getLineTotal());
            }
        }
        return file("sales", csv);
    }

    /** Every product, hidden ones too (active = null), grouped by category. */
    @Transactional(readOnly = true)
    public CsvFile products(String search, String categorySlug, Boolean active) {
        ProductFilter filter = new ProductFilter(search, categorySlug, null, null, null, null, null);
        CsvWriter csv = new CsvWriter().row("SKU", "Product", "Brand", "Category", "Type", "Price", "Stock",
                "Visible in shop", "Warranty (months)", "Performance score");
        for (Product p : productRepository.findAll(ProductSpecifications.forAdmin(filter, active),
                Sort.by("category.name", "name"))) {
            csv.row(p.getSku(), p.getName(), p.getBrand(), p.getCategory().getName(), p.getProductType().name(),
                    p.getPrice(), p.getStockQuantity(), p.getActive(), p.getWarrantyMonths(), p.getPerformanceScore());
        }
        return file("products", csv);
    }

    /** Customers only (no admin or staff), with their orders and money paid, cancelled orders left out. */
    @Transactional(readOnly = true)
    public CsvFile customers(String search) {
        Map<Long, OrderRepository.CustomerTotals> totals = orderRepository.sumPerCustomer(OrderStatus.CANCELLED)
                .stream().collect(Collectors.toMap(OrderRepository.CustomerTotals::getUserId, Function.identity()));
        CsvWriter csv = new CsvWriter().row("Customer", "Email", "Phone", "Joined", "Points balance", "Orders",
                "Total spent");
        for (User user : userRepository.findAll(UserSpecifications.customersMatching(search), NEWEST_FIRST)) {
            OrderRepository.CustomerTotals t = totals.get(user.getId());
            csv.row(fullName(user), user.getEmail(), user.getPhone(), user.getCreatedAt().toLocalDate(),
                    user.getPointsBalance(), t == null ? 0 : t.getOrders(), t == null ? BigDecimal.ZERO : t.getSpent());
        }
        return file("customers", csv);
    }

    private List<Order> findOrders(OrderStatus status, String search, LocalDate from, LocalDate to) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new InvalidInputException("from", "The start date must be on or before the end date.");
        }
        return orderRepository.findAll(
                OrderSpecifications.matching(status, search).and(OrderSpecifications.placedBetween(from, to)),
                NEWEST_FIRST);
    }

    private CsvFile file(String name, CsvWriter csv) {
        return new CsvFile("futuretech-" + name + "-" + LocalDate.now(clock) + ".csv", csv.toBytes());
    }

    private static String fullName(User user) {
        return user.getFirstName() + " " + user.getLastName();
    }
}
