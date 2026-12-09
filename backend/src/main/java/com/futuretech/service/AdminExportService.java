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
import com.futuretech.dto.admin.SalesReportDto;
import com.futuretech.dto.admin.SalesReportDto.CategoryRow;
import com.futuretech.dto.admin.SalesReportDto.Losses;
import com.futuretech.dto.admin.SalesReportDto.ProductRow;
import com.futuretech.dto.admin.SalesReportDto.Summary;
import com.futuretech.dto.admin.SalesReportDto.TrendPoint;
import com.futuretech.dto.admin.SalesReportDto.UnsoldProduct;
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
    private final SalesReportService salesReportService;
    private final Clock clock;

    public AdminExportService(OrderRepository orderRepository, ProductRepository productRepository,
                              UserRepository userRepository, SalesReportService salesReportService, Clock clock) {
        this.orderRepository = orderRepository;
        this.productRepository = productRepository;
        this.userRepository = userRepository;
        this.salesReportService = salesReportService;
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

    /** The sales report as one sheet: a titled section per table, an empty row between them. */
    @Transactional(readOnly = true)
    public CsvFile salesReport(LocalDate from, LocalDate to) {
        SalesReportDto r = salesReportService.report(from, to);
        CsvWriter csv = new CsvWriter()
                .row("FutureTech sales report", r.from() + " to " + r.to(), "compared with " + r.previousFrom() + " to " + r.previousTo())
                .row()
                .row("Summary", "This period", "Previous period");
        Summary c = r.current();
        Summary p = r.previous();
        csv.row("Orders", c.orders(), p.orders())
                .row("Units sold", c.unitsSold(), p.unitsSold())
                .row("Sales (items at checkout prices)", c.salesRevenue(), p.salesRevenue())
                .row("Points discounts", c.pointsDiscounts(), p.pointsDiscounts())
                .row("Net revenue (paid)", c.netRevenue(), p.netRevenue())
                .row("Cost of goods", c.costOfGoods(), p.costOfGoods())
                .row("Gross profit", c.grossProfit(), p.grossProfit())
                .row("Margin %", c.marginPercent(), p.marginPercent())
                .row("Average order value", c.averageOrderValue(), p.averageOrderValue())
                .row();
        Losses l = r.losses();
        csv.row("Losses and costs", "Amount")
                .row("Points discounts given", l.pointsDiscounts())
                .row("Cancelled orders", l.cancelledOrders())
                .row("Sales lost to cancellations", l.cancelledRevenue())
                .row("Products sold below cost", l.belowCostProducts())
                .row("Lost selling below cost", l.belowCostLoss())
                .row("Points customers hold", l.pointsOwed())
                .row("Value of those points (owed)", l.pointsOwedValue())
                .row()
                .row("By category", "Units", "Sales", "Profit", "Margin %", "Share of sales %", "Share of profit %");
        for (CategoryRow row : r.categories()) {
            csv.row(row.category(), row.unitsSold(), row.revenue(), row.profit(), row.marginPercent(), row.revenueShare(),
                    row.profitShare());
        }
        csv.row().row("Top products by profit", "SKU", "Category", "Units", "Sales", "Profit", "Margin %");
        productRows(csv, r.topProducts());
        csv.row().row("Best sellers with a low margin", "SKU", "Category", "Units", "Sales", "Profit", "Margin %");
        productRows(csv, r.lowMarginBestSellers());
        csv.row().row("In stock but not sold", "SKU", "Stock", "Stock value at cost");
        for (UnsoldProduct u : r.unsold()) {
            csv.row(u.name(), u.sku(), u.stock(), u.stockValue());
        }
        csv.row("All unsold stock", "", "", r.unsoldStockValue())
                .row().row(r.trendBucket().equals("DAY") ? "Day" : "Week starting", "Orders", "Net revenue", "Profit");
        for (TrendPoint t : r.trend()) {
            csv.row(t.start(), t.orders(), t.revenue(), t.profit());
        }
        csv.row().row("Insights");
        r.insights().forEach(csv::row);
        return file("sales-report", csv);
    }

    private static void productRows(CsvWriter csv, List<ProductRow> rows) {
        for (ProductRow p : rows) {
            csv.row(p.name(), p.sku(), p.category(), p.unitsSold(), p.revenue(), p.profit(), p.marginPercent());
        }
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
