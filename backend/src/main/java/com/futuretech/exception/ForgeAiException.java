package com.futuretech.exception;

import java.math.BigDecimal;
import java.time.Duration;

import org.springframework.http.HttpStatus;

/** Errors of the AI recommendations. Same idea as AuthException: each case carries its own HTTP status. */
public class ForgeAiException extends RuntimeException {

    private final HttpStatus status;
    private final Duration retryAfter;

    private ForgeAiException(HttpStatus status, String message, Duration retryAfter, Throwable cause) {
        super(message, cause);
        this.status = status;
        this.retryAfter = retryAfter;
    }

    /** No API key, timeout, API error, refusal or unusable answer: the customer gets the same clear fallback. */
    public static ForgeAiException unavailable(Throwable cause) {
        return new ForgeAiException(HttpStatus.SERVICE_UNAVAILABLE,
                "ForgeAI is unavailable right now. Please try again later, or use the manual builder.", null, cause);
    }

    /** The AI answered, but none of its builds passed the rule engine, even after one fix attempt. */
    public static ForgeAiException noValidBuild(BigDecimal budget) {
        return new ForgeAiException(HttpStatus.UNPROCESSABLE_CONTENT,
                "ForgeAI couldn't find a compatible build within $" + budget.toPlainString()
                        + ". Try a higher budget, fewer preferences, or the manual builder.", null, null);
    }

    public static ForgeAiException tooManyRequests(Duration retryAfter) {
        return new ForgeAiException(HttpStatus.TOO_MANY_REQUESTS,
                "You have asked ForgeAI for many builds in a short time. Please wait a bit.", retryAfter, null);
    }

    public HttpStatus getStatus() {
        return status;
    }

    public Duration getRetryAfter() {
        return retryAfter;
    }
}
