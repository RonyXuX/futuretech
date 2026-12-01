package com.futuretech.dto.forge;

import java.math.BigDecimal;

import com.futuretech.forge.ai.UseCase;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

/**
 * What the customer asks ForgeAI for. Decided: no minimum budget. If nothing compatible fits
 * (e.g. "a gaming PC for $300"), the customer gets the closest builds above the budget and a message.
 */
public record RecommendRequest(
        @NotNull @Positive @DecimalMax("20000") @Digits(integer = 5, fraction = 2)
        BigDecimal budget,
        @NotNull
        UseCase useCase,
        // free text such as "quiet, white case, 1440p"; it only steers the AI, every build is still checked
        @Size(max = 500)
        String preferences) {
}
