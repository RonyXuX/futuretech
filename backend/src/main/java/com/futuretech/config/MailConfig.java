package com.futuretech.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableAsync;

/** @EnableAsync lets PasswordResetMailer send emails in the background (see its comment). */
@Configuration
@EnableAsync
@EnableConfigurationProperties(PasswordResetProperties.class)
public class MailConfig {
}
