package com.futuretech.service.auth;

import java.time.Clock;
import java.time.LocalDateTime;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.futuretech.config.PasswordResetProperties;
import com.futuretech.dto.auth.ResetPasswordRequest;
import com.futuretech.entity.PasswordResetToken;
import com.futuretech.entity.User;
import com.futuretech.exception.InvalidInputException;
import com.futuretech.repository.PasswordResetTokenRepository;
import com.futuretech.repository.UserRepository;

@Service
public class PasswordResetService {

    static final String INVALID_LINK = "This reset link is invalid, already used or expired. Please ask for a new one.";

    private final UserRepository userRepository;
    private final PasswordResetTokenRepository tokenRepository;
    private final RefreshTokenService refreshTokenService;
    private final PasswordEncoder passwordEncoder;
    private final PasswordResetMailer mailer;
    private final LoginRateLimiter rateLimiter;
    private final PasswordResetProperties props;
    private final Clock clock;

    public PasswordResetService(UserRepository userRepository, PasswordResetTokenRepository tokenRepository,
                                RefreshTokenService refreshTokenService, PasswordEncoder passwordEncoder,
                                PasswordResetMailer mailer, LoginRateLimiter rateLimiter,
                                PasswordResetProperties props, Clock clock) {
        this.userRepository = userRepository;
        this.tokenRepository = tokenRepository;
        this.refreshTokenService = refreshTokenService;
        this.passwordEncoder = passwordEncoder;
        this.mailer = mailer;
        this.rateLimiter = rateLimiter;
        this.props = props;
        this.clock = clock;
    }

    /**
     * Returns nothing on purpose: the caller always gets the same answer, whether the email has an
     * account or not, so this can't be used to find out who shops here.
     */
    @Transactional
    public void requestReset(String email, String clientIp) {
        rateLimiter.checkAllowed("forgot:" + clientIp);
        User user = userRepository.findByEmail(AuthService.normalize(email)).orElse(null);
        // a disabled staff account must not get back in through a reset link
        if (user == null || !user.getEnabled()) {
            return;
        }
        LocalDateTime now = LocalDateTime.now(clock);
        if (tokenRepository.existsByUserIdAndUsedAtIsNullAndCreatedAtAfter(
                user.getId(), now.minus(props.minTimeBetweenEmails()))) {
            return;   // a link was just sent: don't flood the inbox
        }
        tokenRepository.cancelAllForUser(user.getId(), now);   // only the newest link works

        String raw = SecureTokens.newToken();
        PasswordResetToken token = new PasswordResetToken();
        token.setUser(user);
        token.setTokenHash(SecureTokens.sha256(raw));
        token.setCreatedAt(now);
        token.setExpiresAt(now.plus(props.linkLifetime()));
        tokenRepository.save(token);

        String link = props.frontendUrl() + "/reset-password?token=" + raw;
        mailer.send(user.getId(), user.getEmail(), user.getFirstName(), link);
    }

    @Transactional
    public void resetPassword(ResetPasswordRequest request, String clientIp) {
        rateLimiter.checkAllowed("reset:" + clientIp);
        LocalDateTime now = LocalDateTime.now(clock);
        PasswordResetToken token = tokenRepository.findByTokenHash(SecureTokens.sha256(request.token()))
                .filter(t -> t.isUsableAt(now))
                .orElseThrow(() -> new InvalidInputException("token", INVALID_LINK));

        User user = token.getUser();
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        // Proving access to the email is enough to lift a lock caused by wrong passwords
        user.recordSuccessfulLogin();
        tokenRepository.cancelAllForUser(user.getId(), now);   // this link and any other open one
        // Whoever knew the old password may be logged in somewhere: end every session
        refreshTokenService.revokeAllForUser(user.getId());
    }
}
