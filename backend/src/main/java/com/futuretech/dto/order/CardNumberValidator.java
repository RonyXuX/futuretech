package com.futuretech.dto.order;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

/** Checks the format of a card number only. Nothing is charged and the number is never kept. */
public class CardNumberValidator implements ConstraintValidator<CardNumber, String> {

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        if (value == null) {
            return true;
        }
        String digits = value.replaceAll("[ -]", "");
        return digits.matches("\\d{13,19}") && passesLuhn(digits);
    }

    /**
     * Luhn check (the checksum every real card number has): going from the rightmost digit, double every
     * second digit, subtract 9 when that gives more than 9, and add everything up. The sum must end in 0.
     * It catches a mistyped digit or two swapped neighbours; it does not prove the card exists.
     */
    static boolean passesLuhn(String digits) {
        int sum = 0;
        boolean doubleIt = false;
        for (int i = digits.length() - 1; i >= 0; i--) {
            int digit = digits.charAt(i) - '0';
            if (doubleIt) {
                digit *= 2;
                if (digit > 9) {
                    digit -= 9;
                }
            }
            sum += digit;
            doubleIt = !doubleIt;
        }
        return sum % 10 == 0;
    }
}
