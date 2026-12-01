package com.futuretech.dto.forge;

import java.math.BigDecimal;
import java.util.List;

import com.futuretech.dto.forge.BuildCheckRequest.Item;
import com.futuretech.forge.ai.UseCase;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

/**
 * A build to improve: the same items as /forge/check.
 * useCase is optional; when given, its key parts (e.g. the GPU for gaming) are never downgraded.
 * budget is optional; upgrades may add at most 10% of it (without one, 10% of the build's price).
 */
public record OptimizeRequest(
        @NotNull @Size(max = 30, message = "can have at most 30 different products")
        List<@Valid @NotNull Item> items,
        UseCase useCase,
        @Positive @DecimalMax("20000")
        BigDecimal budget) {

    /** Without a budget, like the builder's first version of this request. */
    public OptimizeRequest(List<Item> items, UseCase useCase) {
        this(items, useCase, null);
    }
}
