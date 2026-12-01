package com.futuretech.dto.forge;

import java.math.BigDecimal;

import com.futuretech.forge.ai.UseCase;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * What the customer asks ForgeAI for. Below about $400 no complete PC can be built from the catalog,
 * so smaller budgets are refused here instead of costing an API call that can't succeed.
 */
public record RecommendRequest(
        @NotNull @DecimalMin(value = "400", message = "must be at least $400 for a complete PC")
        @DecimalMax("20000") @Digits(integer = 5, fraction = 2)
        BigDecimal budget,
        @NotNull
        UseCase useCase,
        // free text such as "quiet, white case, 1440p"; it only steers the AI, every build is still checked
        @Size(max = 500)
        String preferences) {
}
