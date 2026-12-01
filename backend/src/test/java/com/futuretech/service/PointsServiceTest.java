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

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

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
    @InjectMocks private PointsService pointsService;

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
    }

    @Test
    void reverseForOrder_takesBackWhatTheOrderIsStillWorth() {
        Order order = order("611.97");
        when(transactions.sumForOrder(50L)).thenReturn(611);
        when(userRepository.lockPointsBalance(5L)).thenReturn(900);

        pointsService.reverseForOrder(order);

        verify(userRepository).addPoints(5L, -611);
    }

    @Test
    void reverseForOrder_neverMakesTheBalanceNegative() {
        // earned 100, then an admin already removed 70 by hand: only the 30 left are taken back
        when(transactions.sumForOrder(50L)).thenReturn(100);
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
        when(transactions.sumForOrder(50L)).thenReturn(100);
        when(userRepository.lockPointsBalance(5L)).thenReturn(0);

        pointsService.reverseForOrder(order("100.00"));

        verify(transactions, never()).save(any());
        verify(userRepository, never()).addPoints(any(), anyInt());
    }

    @Test
    void reverseForOrder_nothingLeft_doesNothing() {
        when(transactions.sumForOrder(50L)).thenReturn(0);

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
        return order;
    }
}
