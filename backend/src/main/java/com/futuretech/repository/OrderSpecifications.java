package com.futuretech.repository;

import java.util.Locale;

import jakarta.persistence.criteria.Join;

import org.springframework.data.jpa.domain.Specification;

import com.futuretech.entity.Order;
import com.futuretech.entity.User;
import com.futuretech.entity.enums.OrderStatus;

/** Filters for the admin order list. */
public final class OrderSpecifications {

    private OrderSpecifications() {
    }

    /**
     * status = null: every status. search: an order number ("41" or "#41") finds that order; any other text
     * finds the orders of customers whose email or full name contains it.
     */
    public static Specification<Order> matching(OrderStatus status, String search) {
        Specification<Order> spec = (root, query, cb) -> cb.conjunction();
        if (status != null) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        if (search == null || search.isBlank()) {
            return spec;
        }
        String text = search.trim();
        String number = text.startsWith("#") ? text.substring(1).trim() : text;
        // up to 18 digits always fits in a Long
        if (number.matches("\\d{1,18}")) {
            long id = Long.parseLong(number);
            return spec.and((root, query, cb) -> cb.equal(root.get("id"), id));
        }
        String pattern = "%" + ProductSpecifications.escapeLike(text.toLowerCase(Locale.ROOT)) + "%";
        return spec.and((root, query, cb) -> {
            Join<Order, User> user = root.join("user");
            return cb.or(
                    cb.like(cb.lower(user.get("email")), pattern, '\\'),
                    cb.like(cb.lower(cb.concat(cb.concat(user.get("firstName"), " "), user.get("lastName"))),
                            pattern, '\\'));
        });
    }
}
