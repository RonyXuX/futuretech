package com.futuretech.repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import jakarta.persistence.LockModeType;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.futuretech.entity.Product;
import com.futuretech.entity.enums.ProductType;

public interface ProductRepository extends JpaRepository<Product, Long>, JpaSpecificationExecutor<Product> {

    Optional<Product> findBySku(String sku);

    /**
     * SELECT ... FOR UPDATE: a second checkout of the same product waits, then sees the new stock,
     * so we never oversell. Ordered by id so checkouts always lock in the same order (no deadlock).
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM Product p WHERE p.id IN :ids ORDER BY p.id")
    List<Product> findAllByIdForUpdate(@Param("ids") Collection<Long> ids);

    List<Product> findByProductTypeAndActiveTrue(ProductType productType);

    // Loads the category in the same query (otherwise one extra query per product)
    @Override
    @EntityGraph(attributePaths = "category")
    Page<Product> findAll(Specification<Product> spec, Pageable pageable);

    // the CSV export: every matching product, same reason
    @Override
    @EntityGraph(attributePaths = "category")
    List<Product> findAll(Specification<Product> spec, Sort sort);

    @Query("SELECT DISTINCT p.brand FROM Product p WHERE p.active = true ORDER BY p.brand")
    List<String> findActiveBrands();

    @Query("""
            SELECT DISTINCT p.brand FROM Product p
            WHERE p.active = true AND p.category.slug = :slug
            ORDER BY p.brand""")
    List<String> findActiveBrandsInCategory(@Param("slug") String categorySlug);

    // ---------- admin dashboard ----------

    long countByActiveFalse();

    List<Product> findByActiveTrueAndStockQuantityLessThanEqual(int maxStock, Pageable limit);

    /** The report's "didn't sell" list starts from every visible product that has stock. */
    List<Product> findByActiveTrueAndStockQuantityGreaterThan(int minStock);

    // ---------- admin restock ----------

    /**
     * Adds to the stock in one UPDATE (a negative amount removes), and changes nothing (returns 0) if it would go
     * below 0. Adding, not setting: a checkout that sold one a second ago is not undone by the admin's number.
     * clearAutomatically: a Product loaded earlier in this transaction would otherwise keep the old stock.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE Product p SET p.stockQuantity = p.stockQuantity + :amount "
            + "WHERE p.id = :id AND p.stockQuantity + :amount >= 0")
    int addStockIfNotNegative(@Param("id") Long id, @Param("amount") int amount);
}
