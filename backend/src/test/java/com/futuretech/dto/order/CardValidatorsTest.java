package com.futuretech.dto.order;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.YearMonth;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class CardValidatorsTest {

    private final CardNumberValidator cardNumber = new CardNumberValidator();
    private final CardExpiryValidator expiry = new CardExpiryValidator();

    // Well-known test numbers that pass Luhn (Visa 16 and 13 digits, Mastercard, Amex 15 digits)
    @ParameterizedTest
    @ValueSource(strings = {"4242424242424242", "4242 4242 4242 4242", "4111-1111-1111-1111",
            "4222222222222", "5555555555554444", "378282246310005"})
    void cardNumber_luhnValid_isAccepted(String number) {
        assertThat(cardNumber.isValid(number, null)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "4242424242424241",       // last digit mistyped
            "4242424242424224",       // two neighbours swapped
            "424242424242",           // 12 digits: too short
            "42424242424242424242",   // 20 digits: too long
            "4242 4242 4242 424a",    // a letter
            ""})
    void cardNumber_wrongFormatOrChecksum_isRefused(String number) {
        assertThat(cardNumber.isValid(number, null)).isFalse();
    }

    @Test
    void cardNumber_null_isLeftToNotBlank() {
        assertThat(cardNumber.isValid(null, null)).isTrue();
    }

    @Test
    void luhn_doublesEverySecondDigitFromTheRight() {
        // 79927398713: the classic worked example (sum 70)
        assertThat(CardNumberValidator.passesLuhn("79927398713")).isTrue();
        assertThat(CardNumberValidator.passesLuhn("79927398710")).isFalse();
    }

    @Test
    void expiry_thisMonthOrLater_isAccepted_pastOrBadFormat_isRefused() {
        YearMonth now = YearMonth.now();
        String thisMonth = "%02d/%02d".formatted(now.getMonthValue(), now.getYear() % 100);
        YearMonth last = now.minusMonths(1);
        String lastMonth = "%02d/%02d".formatted(last.getMonthValue(), last.getYear() % 100);

        assertThat(expiry.isValid(thisMonth, null)).isTrue();
        assertThat(expiry.isValid("12/99", null)).isTrue();
        assertThat(expiry.isValid(lastMonth, null)).isFalse();
        assertThat(expiry.isValid("13/30", null)).isFalse();
        assertThat(expiry.isValid("1/30", null)).isFalse();
        assertThat(expiry.isValid("12/2030", null)).isFalse();
        assertThat(expiry.isValid(null, null)).isTrue();
    }

    @Test
    void payment_toString_neverShowsCardDetails() {
        var payment = new PlaceOrderRequest.Payment("4242 4242 4242 4242", "12/30", "123");
        assertThat(payment.toString()).doesNotContain("4242").doesNotContain("123");
    }
}
