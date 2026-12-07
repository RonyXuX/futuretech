package com.futuretech.dto.order;

import java.time.YearMonth;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

public class CardExpiryValidator implements ConstraintValidator<CardExpiry, String> {

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        if (value == null) {
            return true;
        }
        if (!value.matches("(0[1-9]|1[0-2])/\\d{2}")) {
            return false;
        }
        YearMonth expiry = YearMonth.of(2000 + Integer.parseInt(value.substring(3)), Integer.parseInt(value.substring(0, 2)));
        return !expiry.isBefore(YearMonth.now());
    }
}
