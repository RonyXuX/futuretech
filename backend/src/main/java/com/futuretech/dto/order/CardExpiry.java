package com.futuretech.dto.order;

import static java.lang.annotation.ElementType.FIELD;
import static java.lang.annotation.ElementType.PARAMETER;
import static java.lang.annotation.ElementType.RECORD_COMPONENT;
import static java.lang.annotation.RetentionPolicy.RUNTIME;

import java.lang.annotation.Documented;
import java.lang.annotation.Retention;
import java.lang.annotation.Target;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;

/** MM/YY, this month or later (a card works until the end of its month). null counts as valid: use @NotBlank. */
@Constraint(validatedBy = CardExpiryValidator.class)
@Target({FIELD, PARAMETER, RECORD_COMPONENT})
@Retention(RUNTIME)
@Documented
public @interface CardExpiry {

    String message() default "must be MM/YY and not in the past";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
