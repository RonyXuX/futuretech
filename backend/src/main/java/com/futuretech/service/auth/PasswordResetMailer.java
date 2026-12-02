package com.futuretech.service.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

import com.futuretech.config.PasswordResetProperties;

/**
 * Sends the reset link. Without MAIL_HOST (local dev, the demo) the link is written to the backend
 * log instead, so the feature works with nothing to set up.
 * {@code @Async}: sending takes a second or two; doing it in the background means "forgot password"
 * answers equally fast for known and unknown emails, so the timing doesn't reveal who has an account.
 */
@Component
public class PasswordResetMailer {

    private static final Logger log = LoggerFactory.getLogger(PasswordResetMailer.class);

    private final ObjectProvider<JavaMailSender> mailSender;
    private final PasswordResetProperties props;

    public PasswordResetMailer(ObjectProvider<JavaMailSender> mailSender, PasswordResetProperties props) {
        this.mailSender = mailSender;
        this.props = props;
    }

    @Async
    public void send(Long userId, String email, String firstName, String link) {
        if (props.mailHost() == null || props.mailHost().isBlank()) {
            // Dev outbox. The user id, not the email, so personal data stays out of the log.
            log.warn("No mail server (MAIL_HOST not set). Password reset link for user {}: {}", userId, link);
            return;
        }
        SimpleMailMessage message = new SimpleMailMessage();
        if (props.mailFrom() != null && !props.mailFrom().isBlank()) {
            message.setFrom(props.mailFrom());
        }
        message.setTo(email);
        message.setSubject("Reset your FutureTech password");
        message.setText(text(firstName, link));
        try {
            mailSender.getObject().send(message);
        } catch (MailException e) {
            // The customer already got the normal answer; they can simply ask again
            log.error("Could not send the password reset email for user {}: {}", userId, e.getMessage());
        }
    }

    String text(String firstName, String link) {
        return """
                Hi %s,

                Someone (hopefully you) asked to reset the password of your FutureTech account.
                Open this link to choose a new password:

                %s

                The link works once and expires in %d minutes.
                If you did not ask for this, ignore this email: your password stays the same.

                FutureTech""".formatted(firstName, link, props.linkLifetime().toMinutes());
    }
}
