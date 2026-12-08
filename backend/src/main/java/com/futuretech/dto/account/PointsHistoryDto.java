package com.futuretech.dto.account;

import java.time.LocalDateTime;
import java.util.List;

import com.futuretech.entity.PointTransaction;
import com.futuretech.entity.enums.PointReason;

/**
 * @param balance         every point the customer has, pending ones included
 * @param available       what can be spent now
 * @param pending         earned on orders not delivered yet, or delivered too recently
 * @param nextAvailableAt when the next pending points become usable; null if none have a date yet
 */
public record PointsHistoryDto(int balance, int available, int pending, LocalDateTime nextAvailableAt,
                               List<Entry> history) {

    /** availableAt: when earned points can be spent; null = pending until the order is delivered. */
    public record Entry(int points, PointReason reason, Long orderId, LocalDateTime createdAt,
                        LocalDateTime availableAt) {

        public static Entry from(PointTransaction t) {
            // getOrder().getId() doesn't load the order: Hibernate already knows the id
            return new Entry(t.getPoints(), t.getReason(), t.getOrder() == null ? null : t.getOrder().getId(),
                    t.getCreatedAt(), t.getAvailableAt());
        }
    }
}
