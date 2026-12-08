package com.futuretech.dto.order;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** No prices here on purpose: checkout always uses the server's current prices. */
public record PlaceOrderRequest(
        @NotEmpty @Size(max = 50, message = "can have at most 50 different products")
        List<@Valid @NotNull CartItem> items,

        @NotNull @Valid
        Shipping shipping,

        @NotNull @Valid
        Payment payment,

        // optional; the rules (minimum, 20% cap, available points) are checked by PointsService
        @Min(0) Integer pointsToUse) {

    public record CartItem(
            @NotNull Long productId,
            @NotNull @Min(1) @Max(value = 10, message = "you can order at most 10 of one product") Integer quantity) {
    }

    public record Shipping(
            @NotBlank @Size(max = 200) String fullName,
            @NotBlank @Size(max = 300) String address,
            @NotBlank @Size(max = 100) String city,
            @NotBlank @Size(max = 30) String phone) {
    }

    /**
     * FAKE payment (no real payments in this project): only the format is checked, then it is dropped.
     * OrderService never reads it, so it is never saved; error replies name the field but never echo the value.
     */
    public record Payment(
            @NotBlank @CardNumber String cardNumber,
            @NotBlank @CardExpiry String expiry,
            @NotBlank @Pattern(regexp = "\\d{3,4}", message = "must be 3 or 4 digits") String cvc) {

        /** Records print every field by default; this keeps card details out of any log line. */
        @Override
        public String toString() {
            return "Payment[hidden]";
        }
    }
}
