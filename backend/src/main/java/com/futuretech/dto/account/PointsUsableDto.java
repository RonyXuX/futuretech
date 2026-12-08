package com.futuretech.dto.account;

import java.math.BigDecimal;

/**
 * What the checkout may offer for an order: the rules live in PointsService, the page only shows them.
 *
 * @param available      points that can be spent now
 * @param maxUsable      the most this order can use (0 when under the minimum)
 * @param maxDiscount    maxUsable in dollars
 * @param minimumToUse   the fewest points that can be used at once
 * @param maxPercent     the largest share of an order that points may pay
 * @param pointsPerDollar how many points make one dollar
 */
public record PointsUsableDto(int available, int maxUsable, BigDecimal maxDiscount, int minimumToUse,
                              int maxPercent, int pointsPerDollar) {
}
