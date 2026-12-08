package com.futuretech.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDateTime;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.futuretech.dto.account.PointsHistoryDto;
import com.futuretech.dto.account.PointsUsableDto;
import com.futuretech.entity.Order;
import com.futuretech.entity.PointTransaction;
import com.futuretech.entity.User;
import com.futuretech.entity.enums.PointReason;
import com.futuretech.exception.ConflictException;
import com.futuretech.exception.InvalidInputException;
import com.futuretech.repository.PointTransactionRepository;
import com.futuretech.repository.UserRepository;

/**
 * The only place with the points rules. Writes the ledger (point_transactions) and the cached balance.
 *
 * Earning: 1 point per whole dollar PAID (the part paid with points earns nothing). Earned points are
 * pending until pendingDays after delivery, so nobody can buy, spend the points and return the item.
 * Spending (decided with the user, like a real store that must stay profitable): 100 points = $1,
 * at least MIN_POINTS_TO_USE at once, and at most MAX_PERCENT of an order's items.
 */
@Service
public class PointsService {

    static final int POINTS_PER_DOLLAR = 100;
    static final int MIN_POINTS_TO_USE = 500;
    static final int MAX_PERCENT = 20;

    private final PointTransactionRepository transactions;
    private final UserRepository userRepository;
    private final Clock clock;
    private final int pendingDays;

    public PointsService(PointTransactionRepository transactions, UserRepository userRepository, Clock clock,
                         @Value("${futuretech.points.pending-days:30}") int pendingDays) {
        this.transactions = transactions;
        this.userRepository = userRepository;
        this.clock = clock;
        this.pendingDays = pendingDays;
    }

    /** 1535.99 -> 1535 points. */
    public int pointsFor(BigDecimal total) {
        return total.setScale(0, RoundingMode.FLOOR).intValueExact();
    }

    /** 1850 points -> $18.50. */
    static BigDecimal discountFor(int points) {
        return BigDecimal.valueOf(points).divide(BigDecimal.valueOf(POINTS_PER_DOLLAR), 2, RoundingMode.UNNECESSARY);
    }

    /** The most points an order with this subtotal may use: MAX_PERCENT of it, in whole points. */
    static int capFor(BigDecimal subtotal) {
        return subtotal.multiply(BigDecimal.valueOf(MAX_PERCENT * POINTS_PER_DOLLAR / 100))
                .setScale(0, RoundingMode.FLOOR).intValueExact();
    }

    /** Points on the amount paid; pending (no availableAt) until the order is delivered. */
    public int awardForOrder(Order order) {
        int points = pointsFor(order.getTotalAmount());
        record(order, points, PointReason.EARNED_PURCHASE, null);
        return points;
    }

    /**
     * Spends points on an order inside the checkout transaction. The user row is locked first, so two
     * checkouts at the same moment can't spend the same points twice.
     *
     * @return the discount in dollars
     * @throws InvalidInputException (400 on pointsToUse) when a rule is broken
     */
    public BigDecimal redeem(Order order, int points) {
        Long userId = order.getUser().getId();
        int balance = userRepository.lockPointsBalance(userId);
        int available = available(balance, userId);
        if (points < MIN_POINTS_TO_USE) {
            throw new InvalidInputException("pointsToUse", "use at least " + MIN_POINTS_TO_USE + " points");
        }
        if (points > available) {
            throw new InvalidInputException("pointsToUse", "you have " + available + " points you can use now");
        }
        int cap = capFor(order.getSubtotalAmount());
        if (points > cap) {
            throw new InvalidInputException("pointsToUse", "points can pay at most " + MAX_PERCENT
                    + "% of an order: up to " + cap + " points for this one");
        }
        record(order, -points, PointReason.REDEEMED, now());
        return discountFor(points);
    }

    /** On delivery: the order's earned points become usable pendingDays later. */
    public void startPendingClock(Order order) {
        transactions.makeEarnedAvailableAt(order.getId(), order.getDeliveredAt().plusDays(pendingDays));
    }

    /**
     * On cancel: takes back the points the order earned and gives back the points spent on it.
     * Earned points are taken back net (so admin adjustments are respected) and never below 0.
     */
    public void reverseForOrder(Order order) {
        int earned = transactions.sumEarnedForOrder(order.getId());
        if (earned > 0) {
            // the earned row stops counting as pending; the reversal below cancels it out
            transactions.makeEarnedAvailableAt(order.getId(), now());
            // An admin may already have removed these points by hand; taking them back again would make
            // the balance negative, so at most what the customer still has is taken back
            int takeBack = Math.min(earned, userRepository.lockPointsBalance(order.getUser().getId()));
            if (takeBack > 0) {
                record(order, -takeBack, PointReason.ORDER_CANCELLED, now());
            }
        }
        if (order.getPointsUsed() > 0) {
            record(order, order.getPointsUsed(), PointReason.REDEEM_REFUNDED, now());
        }
    }

    /**
     * Admin correction, not linked to an order (amount may be negative); usable at once. Refused if the
     * balance would go below 0; the database checks that in the same UPDATE, so it can't race.
     */
    public void adjustByAdmin(User user, int amount) {
        if (amount == 0) {
            throw new InvalidInputException("amount", "must not be 0");
        }
        int balanceBefore = user.getPointsBalance();
        if (userRepository.addPointsIfNotNegative(user.getId(), amount) == 0) {
            throw new ConflictException("The balance is " + balanceBefore + " points, so " + amount
                    + " would make it negative.");
        }
        PointTransaction t = new PointTransaction();
        t.setUser(user);
        t.setPoints(amount);
        t.setReason(PointReason.ADMIN_ADJUSTMENT);
        t.setAvailableAt(now());
        transactions.save(t);
    }

    public int pointsForOrder(Long orderId) {
        return transactions.sumEarnedForOrder(orderId);
    }

    /** GET /api/me/points/usable: what the checkout may offer for this subtotal. */
    @Transactional(readOnly = true)
    public PointsUsableDto usable(Long userId, BigDecimal subtotal) {
        if (subtotal.signum() < 0) {
            throw new InvalidInputException("subtotal", "must not be negative");
        }
        int available = available(balanceOf(userId), userId);
        int max = Math.min(available, capFor(subtotal));
        if (max < MIN_POINTS_TO_USE) {
            max = 0;
        }
        return new PointsUsableDto(available, max, discountFor(max), MIN_POINTS_TO_USE, MAX_PERCENT,
                POINTS_PER_DOLLAR);
    }

    @Transactional(readOnly = true)
    public PointsHistoryDto getHistory(Long userId) {
        int balance = balanceOf(userId);
        int available = available(balance, userId);
        return new PointsHistoryDto(balance, available, balance - available,
                transactions.nextAvailableAt(userId, now()),
                transactions.findByUserIdOrderByCreatedAtDescIdDesc(userId).stream()
                        .map(PointsHistoryDto.Entry::from)
                        .toList());
    }

    /** The balance minus earned points still pending; never below 0 or above the balance. */
    private int available(int balance, Long userId) {
        return Math.max(0, Math.min(balance, balance - transactions.sumPending(userId, now())));
    }

    private int balanceOf(Long userId) {
        return userRepository.findById(userId).map(User::getPointsBalance).orElse(0);
    }

    private LocalDateTime now() {
        return LocalDateTime.now(clock);
    }

    private void record(Order order, int points, PointReason reason, LocalDateTime availableAt) {
        PointTransaction t = new PointTransaction();
        t.setUser(order.getUser());
        t.setOrder(order);
        t.setPoints(points);
        t.setReason(reason);
        t.setAvailableAt(availableAt);
        transactions.save(t);
        userRepository.addPoints(order.getUser().getId(), points);
    }
}
