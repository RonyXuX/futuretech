package com.futuretech.dto.forge;

import java.util.List;

import com.futuretech.dto.forge.BuildCheckRequest.Item;
import com.futuretech.forge.ai.UseCase;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * A build to make cheaper: the same items as /forge/check.
 * useCase is optional; when given, its key parts (e.g. the GPU for gaming) are never downgraded.
 */
public record OptimizeRequest(
        @NotNull @Size(max = 30, message = "can have at most 30 different products")
        List<@Valid @NotNull Item> items,
        UseCase useCase) {
}
