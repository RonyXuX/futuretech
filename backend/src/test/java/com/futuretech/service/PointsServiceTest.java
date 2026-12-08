package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneOffset;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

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

@ExtendWith(MockitoExtension.class)
class PointsServiceTest {

    @Mock private PointTransactionRepository transactions;
    @Mock private UserRepository userRepository;
    private PointsService pointsService;

    /** 2026-12-08 10:00 */
    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 8, 10, 0);

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(NOW.toInstant(ZoneOffset.UTC), ZoneOffset.UTC);
        pointsService = new PointsService(transactions, userRepository, clock, 30);
    }

    @Test
    void onePointPerWholeDollar_roundedDown() {
        assertThat(pointsService.pointsFor(new BigDecimal("1535.99"))).isEqualTo(1535);
        assertThat(pointsService.pointsFor(new BigDecimal("8.99"))).isEqualTo(8);
        assertThat(pointsService.pointsFor(new BigDecimal("0.50"))).isZero();
    }

    @Test
    void awardForOrder_writesLedgerAndUpdatesBalance() {
        Order order = order("611.97");

        int points = pointsService.awardForOrder(order);

        assertThat(points).isEqualTo(611);
        ArgumentCaptor<PointTransaction> saved = ArgumentCaptor.forClass(PointTransaction.class);
        verify(transactions).save(saved.capture());
        assertThat(saved.getValue().getPoints()).isEqualTo(611);
        assertThat(saved.getValue().getReason()).isEqualTo(PointReason.EARNED_PURCHASE);
        verify(userRepository).addPoints(5L, 611);
        assertThat(saved.getValue().getAvailableAt()).isNull();   // pending until the order is delivered
    }

    // ---------- spending points (100 points = $1, at least 500, at most 20% of the order) ----------

    @Test
    void pointValueAndCap() {
        assertThat(PointsService.discountFor(1850)).isEqualByComparingTo("18.50");
        assertThat(PointsService.capFor(new BigDecimal("1249.99"))).isEqualTo(24999);   // $249.99 = 20%
        assertThat(PointsService.capFor(new BigDecimal("30.00"))).isEqualTo(600);
    }

    @Test
    void redeem_writesANegativeEntry_andReturnsTheDiscount() {
        when(userRepository.lockPointsBalance(5L)).thenReturn(1000);
        when(transactions.sumPending(5L, NOW)).thenReturn(0);

        BigDecimal discount = pointsService.redeem(order("1000.00"), 800);

        assertThat(discount).isEqualByComparingTo("8.00");
        ArgumentCaptor<PointTransaction> saved = ArgumentCaptor.forClass(PointTransaction.class);
        verify(transactions).save(saved.capture());
        assertThat(saved.getValue().getPoints()).isEqualTo(-800);
        assertThat(saved.getValue().getReason()).isEqualTo(PointReason.REDEEMED);
        verify(userRepository).addPoints(5L, -800);
    }

    @Test
    void redeem_underTheMinimum_isRefused() {
        when(userRepository.lockPointsBalance(5L)).thenReturn(1000);

        assertThatThrownBy(() -> pointsService.redeem(order("1000.00"), 499))
                .isInstanceOf(InvalidInputException.class)
                .hasMessageContaining("at least 500")
                .extracting("field").isEqualTo("pointsToUse");
        verify(transactions, never()).save(any());
    }

    @Test
    void redeem_pendingPointsCantBeSpent() {
        when(userRepository.lockPointsBalance(5L)).thenReturn(1000);
        when(transactions.sumPending(5L, NOW)).thenReturn(600);   // from an order not delivered yet

        assertThatThrownBy(() -> pointsService.redeem(order("1000.00"), 500))
                .isInstanceOf(InvalidInputException.class)
                .hasMessageContaining("400 points you can use now");
    }

    @Test
    void redeem_moreThan20PercentOfTheOrder_isRefused() {
        when(userRepository.lockPointsBalance(5L)).thenReturn(5000);

        assertThatThrownBy(() -> pointsService.redeem(order("30.00"), 700))
                .isInstanceOf(InvalidInputException.class)
                .hasMessageContaining("20%").hasMessageContaining("600 points");
    }

    @Test
    void usable_isTheSmallerOfAvailableAndTheCap_orNothingUnderTheMinimum() {
        User user = user(2000);
        when(userRepository.findById(5L)).thenReturn(java.util.Optional.of(user));
        when(transactions.sumPending(5L, NOW)).thenReturn(500);

        PointsUsableDto forFifty = pointsService.usable(5L, new BigDecimal("50.00"));
        assertThat(forFifty.available()).isEqualTo(1500);
        assertThat(forFifty.maxUsable()).isEqualTo(1000);        // 20% of $50
        assertThat(forFifty.maxDiscount()).isEqualByComparingTo("10.00");

        assertThat(pointsService.usable(5L, new BigDecimal("20.00")).maxUsable()).isZero();   // 400 < 500
        assertThat(pointsService.usable(5L, new BigDecimal("5000")).maxUsable()).isEqualTo(1500);
    }

    @Test
    void history_splitsAvailableAndPending() {
        when(userRepository.findById(5L)).thenReturn(java.util.Optional.of(user(900)));
        when(transactions.sumPending(5L, NOW)).thenReturn(300);
        when(transactions.nextAvailableAt(5L, NOW)).thenReturn(NOW.plusDays(12));

        PointsHistoryDto history = pointsService.getHistory(5L);

        assertThat(history.balance()).isEqualTo(900);
        assertThat(history.available()).isEqualTo(600);
        assertThat(history.pending()).isEqualTo(300);
        assertThat(history.nextAvailableAt()).isEqualTo(NOW.plusDays(12));
    }

    @Test
    void delivery_makesTheEarnedPointsUsable30DaysLater() {
        Order order = order("100.00");
        order.setDeliveredAt(NOW);

        pointsService.startPendingClock(order);

        verify(transactions).makeEarnedAvailableAt(50L, NOW.plusDays(30));
    }

    @Test
    void reverseForOrder_alsoGivesBackThePointsSpentOnIt() {
        Order order = order("992.00");
        order.setPointsUsed(800);
        when(transactions.sumEarnedForOrder(50L)).thenReturn(992);
        when(userRepository.lockPointsBalance(5L)).thenReturn(2000);

        pointsService.reverseForOrder(order);

        ArgumentCaptor<PointTransaction> saved = ArgumentCaptor.forClass(PointTransaction.class);
        verify(transactions, org.mockito.Mockito.times(2)).save(saved.capture());
        assertThat(saved.getAllValues()).extracting(PointTransaction::getPoints, PointTransaction::getReason)
                .containsExactly(org.assertj.core.groups.Tuple.tuple(-992, PointReason.ORDER_CANCELLED),
                        org.assertj.core.groups.Tuple.tuple(800, PointReason.REDEEM_REFUNDED));
        verify(transactions).makeEarnedAvailableAt(50L, NOW);   // the pending row no longer counts as pending
    }

    @Test
    void reverseForOrder_takesBackWhatTheOrderIsStillWorth() {
        Order order = order("611.97");
        when(transactions.sumEarnedForOrder(50L)).thenReturn(611);
        when(userRepository.lockPointsBalance(5L)).thenReturn(900);

        pointsService.reverseForOrder(order);

        verify(userRepository).addPoints(5L, -611);
    }

    @Test
    void reverseForOrder_neverMakesTheBalanceNegative() {
        // earned 100, then an admin already removed 70 by hand: only the 30 left are taken back
        when(transactions.sumEarnedForOrder(50L)).thenReturn(100);
        when(userRepository.lockPointsBalance(5L)).thenReturn(30);

        pointsService.reverseForOrder(order("100.00"));

        ArgumentCaptor<PointTransaction> saved = ArgumentCaptor.forClass(PointTransaction.class);
        verify(transactions).save(saved.capture());
        assertThat(saved.getValue().getPoints()).isEqualTo(-30);
        assertThat(saved.getValue().getReason()).isEqualTo(PointReason.ORDER_CANCELLED);
        verify(userRepository).addPoints(5L, -30);
    }

    @Test
    void reverseForOrder_balanceAlreadyZero_takesNothing() {
        when(transactions.sumEarnedForOrder(50L)).thenReturn(100);
        when(userRepository.lockPointsBalance(5L)).thenReturn(0);

        pointsService.reverseForOrder(order("100.00"));

        verify(transactions, never()).save(any());
        verify(userRepository, never()).addPoints(any(), anyInt());
    }

    @Test
    void reverseForOrder_nothingLeft_doesNothing() {
        when(transactions.sumEarnedForOrder(50L)).thenReturn(0);

        pointsService.reverseForOrder(order("10.00"));

        verify(transactions, never()).save(any());
    }

    // ---------- admin adjustments ----------

    @Test
    void adjustByAdmin_writesLedgerEntryWithoutOrder() {
        User user = user(100);
        when(userRepository.addPointsIfNotNegative(5L, -40)).thenReturn(1);

        pointsService.adjustByAdmin(user, -40);

        ArgumentCaptor<PointTransaction> saved = ArgumentCaptor.forClass(PointTransaction.class);
        verify(transactions).save(saved.capture());
        assertThat(saved.getValue().getPoints()).isEqualTo(-40);
        assertThat(saved.getValue().getReason()).isEqualTo(PointReason.ADMIN_ADJUSTMENT);
        assertThat(saved.getValue().getOrder()).isNull();
    }

    @Test
    void adjustByAdmin_belowZero_isRefusedAndWritesNothing() {
        User user = user(100);
        when(userRepository.addPointsIfNotNegative(5L, -150)).thenReturn(0);  // the database refused it

        assertThatThrownBy(() -> pointsService.adjustByAdmin(user, -150))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("100");
        verify(transactions, never()).save(any());
    }

    @Test
    void adjustByAdmin_zero_isRejectedBeforeTouchingTheDatabase() {
        User user = user(100);
        assertThatThrownBy(() -> pointsService.adjustByAdmin(user, 0))
                .isInstanceOf(InvalidInputException.class)
                .extracting("field").isEqualTo("amount");
        verifyNoInteractions(userRepository, transactions);
    }

    private static User user(int balance) {
        User user = new User();
        user.setId(5L);
        user.setPointsBalance(balance);
        return user;
    }

    private static Order order(String total) {
        User user = new User();
        user.setId(5L);
        Order order = new Order();
        order.setId(50L);
        order.setUser(user);
        order.setTotalAmount(new BigDecimal(total));
        order.setSubtotalAmount(new BigDecimal(total));
        return order;
    }
}
