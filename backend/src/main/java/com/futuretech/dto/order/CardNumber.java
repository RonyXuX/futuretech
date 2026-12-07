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

/** 13-19 digits (spaces or dashes between them are fine) that pass the Luhn check. null counts as valid: use @NotBlank. */
@Constraint(validatedBy = CardNumberValidator.class)
@Target({FIELD, PARAMETER, RECORD_COMPONENT})
@Retention(RUNTIME)
@Documented
public @interface CardNumber {

    String message() default "is not a valid card number";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
