package com.futuretech.config;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("futuretech.password-reset")
public record PasswordResetProperties(
        Duration linkLifetime,
        Duration minTimeBetweenEmails,  // per account, so nobody can flood someone's inbox
        String frontendUrl,             // the emailed link points to <frontendUrl>/reset-password
        String mailHost,                // empty = no mail server: the link is written to the log instead
        String mailFrom) {
}
