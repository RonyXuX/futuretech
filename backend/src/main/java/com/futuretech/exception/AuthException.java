package com.futuretech.exception;

import java.time.Duration;

import org.springframework.http.HttpStatus;

/** retryAfter becomes the Retry-After header. */
public class AuthException extends RuntimeException {

    private final HttpStatus status;
    private final Duration retryAfter;

    private AuthException(HttpStatus status, String message, Duration retryAfter) {
        super(message);
        this.status = status;
        this.retryAfter = retryAfter;
    }

    /** Same message for "no such email" and "wrong password", so attackers can't tell which. */
    public static AuthException invalidCredentials() {
        return new AuthException(HttpStatus.UNAUTHORIZED, "Invalid email or password", null);
    }

    public static AuthException accountLocked(Duration retryAfter) {
        return new AuthException(HttpStatus.LOCKED,
                "Too many failed logins. This account is locked, try again later.", retryAfter);
    }

    /** Only said after the right password, so it doesn't tell strangers which emails exist. */
    public static AuthException accountDisabled() {
        return new AuthException(HttpStatus.FORBIDDEN, "This account is disabled. Please contact the store admin.", null);
    }

    public static AuthException tooManyAttempts(Duration retryAfter) {
        return new AuthException(HttpStatus.TOO_MANY_REQUESTS,
                "Too many attempts from your network. Please wait a minute.", retryAfter);
    }

    public static AuthException emailAlreadyUsed() {
        return new AuthException(HttpStatus.CONFLICT, "An account with this email already exists", null);
    }

    public static AuthException invalidRefreshToken() {
        return new AuthException(HttpStatus.UNAUTHORIZED, "Session expired, please log in again", null);
    }

    public HttpStatus getStatus() {
        return status;
    }

    public Duration getRetryAfter() {
        return retryAfter;
    }
}
