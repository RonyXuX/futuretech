package com.futuretech.entity.enums;

public enum PointReason {
    EARNED_PURCHASE,
    ORDER_CANCELLED,
    ADMIN_ADJUSTMENT,
    /** Spent on an order at checkout (negative). */
    REDEEMED,
    /** The points spent on an order, given back when it was cancelled. */
    REDEEM_REFUNDED
}
