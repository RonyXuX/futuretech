package com.futuretech.service.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Duration;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

import com.futuretech.config.PasswordResetProperties;

@ExtendWith(MockitoExtension.class)
class PasswordResetMailerTest {

    private static final String LINK = "http://localhost:4200/reset-password?token=abc";

    @Mock
    private ObjectProvider<JavaMailSender> provider;
    @Mock
    private JavaMailSender sender;

    private PasswordResetMailer mailer(String mailHost) {
        return new PasswordResetMailer(provider, new PasswordResetProperties(Duration.ofMinutes(30),
                Duration.ofMinutes(1), "http://localhost:4200", mailHost, "shop@example.com"));
    }

    @Test
    void withoutAMailServer_nothingIsSent_theLinkGoesToTheLog() {
        mailer("").send(1L, "lina@example.com", "Lina", LINK);

        verifyNoInteractions(provider);
    }

    @Test
    void withAMailServer_emailsTheLinkToTheCustomer() {
        when(provider.getObject()).thenReturn(sender);

        mailer("smtp.example.com").send(1L, "lina@example.com", "Lina", LINK);

        ArgumentCaptor<SimpleMailMessage> sent = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(sender).send(sent.capture());
        assertThat(sent.getValue().getTo()).containsExactly("lina@example.com");
        assertThat(sent.getValue().getFrom()).isEqualTo("shop@example.com");
        assertThat(sent.getValue().getText()).contains("Hi Lina,", LINK, "expires in 30 minutes");
    }

    @Test
    void aMailServerError_isLoggedNotThrown() {
        when(provider.getObject()).thenReturn(sender);
        doThrow(new MailSendException("server down")).when(sender).send(any(SimpleMailMessage.class));

        mailer("smtp.example.com").send(1L, "lina@example.com", "Lina", LINK);   // no exception
    }
}
