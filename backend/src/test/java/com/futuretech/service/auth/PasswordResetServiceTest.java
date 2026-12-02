package com.futuretech.service.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import com.futuretech.config.PasswordResetProperties;
import com.futuretech.dto.auth.ResetPasswordRequest;
import com.futuretech.entity.PasswordResetToken;
import com.futuretech.entity.User;
import com.futuretech.exception.AuthException;
import com.futuretech.exception.InvalidInputException;
import com.futuretech.repository.PasswordResetTokenRepository;
import com.futuretech.repository.UserRepository;
import com.futuretech.support.MutableClock;

@ExtendWith(MockitoExtension.class)
class PasswordResetServiceTest {

    private static final String IP = "10.0.0.1";
    static final PasswordResetProperties PROPS = new PasswordResetProperties(Duration.ofMinutes(30),
            Duration.ofMinutes(1), "http://localhost:4200", "", "");

    @Mock
    private UserRepository userRepository;
    @Mock
    private PasswordResetTokenRepository tokenRepository;
    @Mock
    private RefreshTokenService refreshTokenService;
    @Mock
    private PasswordResetMailer mailer;
    @Mock
    private LoginRateLimiter rateLimiter;

    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder(4);
    private final MutableClock clock = new MutableClock(Instant.parse("2026-12-03T12:00:00Z"));
    private PasswordResetService service;
    private User lina;

    @BeforeEach
    void setUp() {
        service = new PasswordResetService(userRepository, tokenRepository, refreshTokenService, passwordEncoder,
                mailer, rateLimiter, PROPS, clock);
        lina = new User();
        lina.setId(1L);
        lina.setEmail("lina@example.com");
        lina.setFirstName("Lina");
        lina.setPasswordHash(passwordEncoder.encode("Old1password"));
    }

    // ---------- asking for a link

    @Test
    void requestReset_knownEmail_storesOnlyTheHash_andEmailsTheLink() {
        when(userRepository.findByEmail("lina@example.com")).thenReturn(Optional.of(lina));

        service.requestReset("  LINA@Example.com ", IP);

        ArgumentCaptor<PasswordResetToken> saved = ArgumentCaptor.forClass(PasswordResetToken.class);
        verify(tokenRepository).save(saved.capture());
        ArgumentCaptor<String> link = ArgumentCaptor.forClass(String.class);
        verify(mailer).send(eq(1L), eq("lina@example.com"), eq("Lina"), link.capture());

        String raw = link.getValue().substring("http://localhost:4200/reset-password?token=".length());
        assertThat(link.getValue()).startsWith("http://localhost:4200/reset-password?token=");
        assertThat(saved.getValue().getTokenHash()).isEqualTo(SecureTokens.sha256(raw)).isNotEqualTo(raw);
        assertThat(saved.getValue().getExpiresAt()).isEqualTo(now().plusMinutes(30));
        verify(tokenRepository).cancelAllForUser(1L, now());   // older links stop working
    }

    @Test
    void requestReset_unknownEmail_quietlyDoesNothing() {
        when(userRepository.findByEmail("nobody@example.com")).thenReturn(Optional.empty());

        service.requestReset("nobody@example.com", IP);   // no exception: same answer as a known email

        verify(tokenRepository, never()).save(any());
        verify(mailer, never()).send(anyLong(), anyString(), anyString(), anyString());
    }

    @Test
    void requestReset_linkSentLessThanAMinuteAgo_noSecondEmail() {
        when(userRepository.findByEmail("lina@example.com")).thenReturn(Optional.of(lina));
        when(tokenRepository.existsByUserIdAndUsedAtIsNullAndCreatedAtAfter(1L, now().minusMinutes(1)))
                .thenReturn(true);

        service.requestReset("lina@example.com", IP);

        verify(tokenRepository, never()).save(any());
        verify(mailer, never()).send(anyLong(), anyString(), anyString(), anyString());
    }

    @Test
    void requestReset_isRateLimitedPerAddress() {
        doThrow(AuthException.tooManyAttempts(Duration.ofSeconds(30))).when(rateLimiter).checkAllowed("forgot:" + IP);

        assertThatThrownBy(() -> service.requestReset("lina@example.com", IP)).isInstanceOf(AuthException.class);
        verify(userRepository, never()).findByEmail(any());
    }

    // ---------- using the link

    @Test
    void resetPassword_validLink_setsThePassword_unlocks_andLogsOutEverywhere() {
        lina.setLockedUntil(now().plusMinutes(10));
        lina.setFailedLoginAttempts(3);
        storedToken("good-token", now().plusMinutes(20), null);

        service.resetPassword(new ResetPasswordRequest("good-token", "New1password"), IP);

        assertThat(passwordEncoder.matches("New1password", lina.getPasswordHash())).isTrue();
        assertThat(lina.getLockedUntil()).isNull();
        assertThat(lina.getFailedLoginAttempts()).isZero();
        verify(tokenRepository).cancelAllForUser(1L, now());     // the link works only once
        verify(refreshTokenService).revokeAllForUser(1L);
    }

    @Test
    void resetPassword_expiredLink_isRefused() {
        storedToken("old-token", now().minusSeconds(1), null);

        assertRefused("old-token");
    }

    @Test
    void resetPassword_usedLink_isRefused() {
        storedToken("used-token", now().plusMinutes(20), now().minusMinutes(5));

        assertRefused("used-token");
    }

    @Test
    void resetPassword_unknownLink_isRefused() {
        when(tokenRepository.findByTokenHash(SecureTokens.sha256("made-up"))).thenReturn(Optional.empty());

        assertRefused("made-up");
    }

    private void assertRefused(String rawToken) {
        String oldHash = lina.getPasswordHash();
        assertThatThrownBy(() -> service.resetPassword(new ResetPasswordRequest(rawToken, "New1password"), IP))
                .isInstanceOf(InvalidInputException.class)
                .hasMessage(PasswordResetService.INVALID_LINK)
                .extracting(e -> ((InvalidInputException) e).getField()).isEqualTo("token");
        assertThat(lina.getPasswordHash()).isEqualTo(oldHash);
        verify(refreshTokenService, never()).revokeAllForUser(any());
    }

    private void storedToken(String raw, LocalDateTime expiresAt, LocalDateTime usedAt) {
        PasswordResetToken token = new PasswordResetToken();
        token.setUser(lina);
        token.setTokenHash(SecureTokens.sha256(raw));
        token.setCreatedAt(now().minusMinutes(10));
        token.setExpiresAt(expiresAt);
        token.setUsedAt(usedAt);
        when(tokenRepository.findByTokenHash(SecureTokens.sha256(raw))).thenReturn(Optional.of(token));
    }

    private LocalDateTime now() {
        return LocalDateTime.now(clock);
    }
}
