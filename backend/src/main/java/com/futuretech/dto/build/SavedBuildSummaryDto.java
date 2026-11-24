package com.futuretech.dto.build;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import com.futuretech.entity.enums.BuildSource;

/**
 * One row of "My builds". No compatibility report here (that needs every part's specs);
 * it is in the detail view.
 *
 * @param totalPrice at today's prices, counting only parts that are still sold
 */
public record SavedBuildSummaryDto(Long id, String name, BuildSource source, String useCase, BigDecimal budget,
                                   int partCount, BigDecimal totalPrice, LocalDateTime createdAt) {
}
