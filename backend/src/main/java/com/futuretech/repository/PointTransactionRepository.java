package com.futuretech.repository;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.futuretech.entity.PointTransaction;

public interface PointTransactionRepository extends JpaRepository<PointTransaction, Long> {

    // newest first; the id breaks ties between entries made at the same moment
    List<PointTransaction> findByUserIdOrderByCreatedAtDescIdDesc(Long userId);

    /** Net points an order earned: earned at checkout minus anything taken back (not the points spent on it). */
    @Query("""
            SELECT COALESCE(SUM(t.points), 0) FROM PointTransaction t WHERE t.order.id = :orderId
            AND t.reason IN (com.futuretech.entity.enums.PointReason.EARNED_PURCHASE,
                             com.futuretech.entity.enums.PointReason.ORDER_CANCELLED)""")
    int sumEarnedForOrder(@Param("orderId") Long orderId);

    /** Earned points that can't be spent yet (their order isn't delivered, or not long enough ago). */
    @Query("""
            SELECT COALESCE(SUM(t.points), 0) FROM PointTransaction t WHERE t.user.id = :userId AND t.points > 0
            AND (t.availableAt IS NULL OR t.availableAt > :now)""")
    int sumPending(@Param("userId") Long userId, @Param("now") LocalDateTime now);

    /** When the next pending points become usable; null if none are waiting with a date. */
    @Query("""
            SELECT MIN(t.availableAt) FROM PointTransaction t WHERE t.user.id = :userId AND t.points > 0
            AND t.availableAt > :now""")
    LocalDateTime nextAvailableAt(@Param("userId") Long userId, @Param("now") LocalDateTime now);

    /**
     * Sets when an order's earned points become usable: on delivery, or right away when it is cancelled.
     * Not clearAutomatically: that would detach the order the caller is still changing.
     */
    @Modifying(flushAutomatically = true)
    @Query("""
            UPDATE PointTransaction t SET t.availableAt = :at WHERE t.order.id = :orderId
            AND t.reason = com.futuretech.entity.enums.PointReason.EARNED_PURCHASE
            AND (t.availableAt IS NULL OR t.availableAt > :at)""")
    int makeEarnedAvailableAt(@Param("orderId") Long orderId, @Param("at") LocalDateTime at);
}
