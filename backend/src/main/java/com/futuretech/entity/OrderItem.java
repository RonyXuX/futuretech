package com.futuretech.entity;

import java.math.BigDecimal;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "order_items")
@Getter
@Setter
@NoArgsConstructor
public class OrderItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id")
    private Order order;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "product_id")
    private Product product;

    @Column(nullable = false)
    private Integer quantity;

    // Copied from product.price at checkout, so later price changes don't affect old orders
    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal unitPrice;

    // Copied from product.costPrice at checkout, for the same reason: the report shows the profit actually made
    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal unitCost;

    public BigDecimal getLineCost() {
        return unitCost.multiply(BigDecimal.valueOf(quantity));
    }

    public BigDecimal getLineTotal() {
        return unitPrice.multiply(BigDecimal.valueOf(quantity));
    }
}
