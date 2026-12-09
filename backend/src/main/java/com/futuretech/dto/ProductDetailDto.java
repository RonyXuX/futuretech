package com.futuretech.dto;

import java.math.BigDecimal;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.futuretech.entity.Product;
import com.futuretech.entity.enums.ProductType;

/**
 * specs is null for products without a spec table (accessories, peripherals).
 * costPrice is only filled for the admin; when null it is left out of the JSON, so the shop never even sees the field.
 */
public record ProductDetailDto(
        Long id,
        String sku,
        String name,
        String brand,
        String description,
        BigDecimal price,
        boolean inStock,
        Integer stockQuantity,
        ProductType productType,
        CategoryDto category,
        Integer warrantyMonths,
        Integer performanceScore,
        String imageUrl,
        boolean active,
        ProductSpecsDto specs,
        @JsonInclude(JsonInclude.Include.NON_NULL)
        BigDecimal costPrice) {

    /** The shop's view: no cost price. Needs an open transaction: the category is lazy. */
    public static ProductDetailDto from(Product p, ProductSpecsDto specs) {
        return of(p, specs, null);
    }

    /** The admin's view, with the cost price. */
    public static ProductDetailDto forAdmin(Product p, ProductSpecsDto specs) {
        return of(p, specs, p.getCostPrice());
    }

    /** Staff see the admin product pages, but no money beyond the shop price. */
    public ProductDetailDto withoutCost() {
        return new ProductDetailDto(id, sku, name, brand, description, price, inStock, stockQuantity, productType,
                category, warrantyMonths, performanceScore, imageUrl, active, specs, null);
    }

    private static ProductDetailDto of(Product p, ProductSpecsDto specs, BigDecimal costPrice) {
        return new ProductDetailDto(
                p.getId(), p.getSku(), p.getName(), p.getBrand(), p.getDescription(), p.getPrice(),
                p.getStockQuantity() > 0, p.getStockQuantity(), p.getProductType(),
                CategoryDto.from(p.getCategory()), p.getWarrantyMonths(), p.getPerformanceScore(),
                p.getImageUrl(), p.getActive(), specs, costPrice);
    }
}
