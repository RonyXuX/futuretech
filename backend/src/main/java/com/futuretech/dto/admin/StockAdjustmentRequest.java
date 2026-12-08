package com.futuretech.dto.admin;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/** Pieces to add (a delivery came in) or remove (damaged, miscounted). The limits only catch typos. */
public record StockAdjustmentRequest(@NotNull @Min(-10_000) @Max(10_000) Integer amount) {
}
