package com.futuretech.repository;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import jakarta.persistence.LockModeType;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.futuretech.entity.Order;
import com.futuretech.entity.OrderItem;
import com.futuretech.entity.enums.OrderStatus;

public interface OrderRepository extends JpaRepository<Order, Long>, JpaSpecificationExecutor<Order> {

    @EntityGraph(attributePaths = "items")
    List<Order> findByUserIdOrderByCreatedAtDesc(Long userId);

    // Someone else's order looks exactly like a missing one, so ids can't be probed
    @EntityGraph(attributePaths = {"items", "items.product"})
    Optional<Order> findByIdAndUserId(Long id, Long userId);

    /**
     * Row lock for cancel, so two clicks can't both pass the "still PLACED?" check.
     * No EntityGraph: PostgreSQL can't lock rows of an outer join.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Order> findWithLockByIdAndUserId(Long id, Long userId);

    // ---------- admin: every customer's orders ----------

    // Only the customer is joined: fetching the items collection here would make Hibernate
    // page in memory. The items come in one batch per page instead (@BatchSize on Order.items).
    @Override
    @EntityGraph(attributePaths = "user")
    Page<Order> findAll(Pageable pageable);

    // the status filter and the search (OrderSpecifications); same reason as above for joining only the customer
    @Override
    @EntityGraph(attributePaths = "user")
    Page<Order> findAll(Specification<Order> spec, Pageable pageable);

    // the CSV export: every matching order, not a page, with the customer in the same query
    @Override
    @EntityGraph(attributePaths = "user")
    List<Order> findAll(Specification<Order> spec, Sort sort);

    /** Sales lines export: the items of these orders with order, customer, product and category in one query. */
    @Query("""
            SELECT i FROM OrderItem i
            JOIN FETCH i.order o JOIN FETCH o.user JOIN FETCH i.product p JOIN FETCH p.category
            WHERE o.id IN :orderIds
            ORDER BY o.createdAt DESC, o.id DESC, i.id""")
    List<OrderItem> findItemsWithProducts(@Param("orderIds") Collection<Long> orderIds);

    // ---------- sales report (SalesReportService) ----------

    /** One order of the report: what was sold, the points discount, what was paid, and what the goods cost. */
    interface ReportOrderRow {
        LocalDateTime getCreatedAt();

        BigDecimal getSubtotal();

        BigDecimal getPointsDiscount();

        BigDecimal getPaid();

        BigDecimal getCost();

        long getUnits();
    }

    @Query("""
            SELECT o.createdAt AS createdAt, o.subtotalAmount AS subtotal, o.pointsDiscount AS pointsDiscount,
                   o.totalAmount AS paid, SUM(i.unitCost * i.quantity) AS cost, SUM(i.quantity) AS units
            FROM Order o JOIN o.items i
            WHERE o.createdAt >= :from AND o.createdAt < :before AND o.status <> :excluded
            GROUP BY o.id, o.createdAt, o.subtotalAmount, o.pointsDiscount, o.totalAmount""")
    List<ReportOrderRow> findReportOrders(@Param("from") LocalDateTime from, @Param("before") LocalDateTime before,
                                          @Param("excluded") OrderStatus excluded);

    /** One product of the report: pieces sold, sales and cost (at the prices of each sale). */
    interface ReportProductRow {
        Long getProductId();

        String getSku();

        String getName();

        String getCategory();

        long getUnits();

        BigDecimal getRevenue();

        BigDecimal getCost();
    }

    @Query("""
            SELECT p.id AS productId, p.sku AS sku, p.name AS name, c.name AS category, SUM(i.quantity) AS units,
                   SUM(i.unitPrice * i.quantity) AS revenue, SUM(i.unitCost * i.quantity) AS cost
            FROM OrderItem i JOIN i.order o JOIN i.product p JOIN p.category c
            WHERE o.createdAt >= :from AND o.createdAt < :before AND o.status <> :excluded
            GROUP BY p.id, p.sku, p.name, c.name""")
    List<ReportProductRow> findReportProducts(@Param("from") LocalDateTime from, @Param("before") LocalDateTime before,
                                              @Param("excluded") OrderStatus excluded);

    /** Cancelled orders placed in the period: how many, and the money they would have brought. */
    @Query("""
            SELECT COUNT(o) AS orders, COALESCE(SUM(o.totalAmount), 0) AS revenue
            FROM Order o WHERE o.createdAt >= :from AND o.createdAt < :before AND o.status = :status""")
    SalesTotals sumByStatus(@Param("from") LocalDateTime from, @Param("before") LocalDateTime before,
                            @Param("status") OrderStatus status);

    interface CustomerTotals {
        Long getUserId();

        long getOrders();

        BigDecimal getSpent();
    }

    /** Orders and money paid per customer, leaving out one status (cancelled). Customers without orders are absent. */
    @Query("""
            SELECT o.user.id AS userId, COUNT(o) AS orders, SUM(o.totalAmount) AS spent
            FROM Order o WHERE o.status <> :excluded GROUP BY o.user.id""")
    List<CustomerTotals> sumPerCustomer(@Param("excluded") OrderStatus excluded);

    @EntityGraph(attributePaths = {"user", "items", "items.product"})
    Optional<Order> findDetailedById(Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Order> findWithLockById(Long id);

    // ---------- admin dashboard ----------

    long countByStatus(OrderStatus status);

    /** Totals of the orders placed since a moment, leaving out one status (cancelled). */
    interface SalesTotals {
        long getOrders();

        BigDecimal getRevenue();
    }

    @Query("""
            SELECT COUNT(o) AS orders, COALESCE(SUM(o.totalAmount), 0) AS revenue
            FROM Order o WHERE o.createdAt >= :from AND o.status <> :excluded""")
    SalesTotals sumSalesSince(@Param("from") LocalDateTime from, @Param("excluded") OrderStatus excluded);

    interface TopSellerRow {
        Long getProductId();

        String getName();

        long getUnitsSold();

        BigDecimal getRevenue();
    }

    /** Most pieces sold first; the Pageable only limits how many come back. */
    @Query("""
            SELECT p.id AS productId, p.name AS name, SUM(i.quantity) AS unitsSold,
                   SUM(i.unitPrice * i.quantity) AS revenue
            FROM OrderItem i JOIN i.product p JOIN i.order o
            WHERE o.createdAt >= :from AND o.status <> :excluded
            GROUP BY p.id, p.name
            ORDER BY SUM(i.quantity) DESC, SUM(i.unitPrice * i.quantity) DESC""")
    List<TopSellerRow> findTopSellersSince(@Param("from") LocalDateTime from, @Param("excluded") OrderStatus excluded,
                                          Pageable limit);
}
