package com.futuretech.dto.build;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * One card in the shop's "ForgeAI Models": a build a customer shared. Never the owner's email or id.
 *
 * @param author      "a FutureTech customer", or the owner's first name and last initial ("Sara M.")
 * @param totalPrice  today's price of its parts
 * @param available   every part is still sold and in stock, so the whole build can be bought now
 */
public record ForgeModelSummaryDto(Long id, String name, String author, String useCase, int partCount,
                                   BigDecimal totalPrice, boolean available, LocalDateTime sharedAt) {
}
