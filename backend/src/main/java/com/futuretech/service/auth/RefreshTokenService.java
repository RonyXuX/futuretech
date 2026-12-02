package com.futuretech.service.auth;

import java.time.Clock;
import java.time.LocalDateTime;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.futuretech.config.SecurityProperties;
import com.futuretech.entity.RefreshToken;
import com.futuretech.entity.User;
import com.futuretech.exception.AuthException;
import com.futuretech.repository.RefreshTokenRepository;

/**
 * Only hashes are stored. Each refresh uses up the token and issues a new one; if a used token
 * comes back, it was copied, so all of that user's sessions are ended.
 */
@Service
public class RefreshTokenService {

    private static final Logger log = LoggerFactory.getLogger(RefreshTokenService.class);

    private final RefreshTokenRepository repository;
    private final SecurityProperties props;
    private final Clock clock;

    public RefreshTokenService(RefreshTokenRepository repository, SecurityProperties props, Clock clock) {
        this.repository = repository;
        this.props = props;
        this.clock = clock;
    }

    public record Rotation(User user, String newRawToken) {
    }

    public String create(User user) {
        String raw = SecureTokens.newToken();

        LocalDateTime now = LocalDateTime.now(clock);
        RefreshToken token = new RefreshToken();
        token.setUser(user);
        token.setTokenHash(SecureTokens.sha256(raw));
        token.setCreatedAt(now);
        token.setExpiresAt(now.plus(props.refreshTokenLifetime()));
        repository.save(token);
        return raw;
    }

    /** Must run inside a transaction. */
    public Rotation rotate(String rawToken) {
        LocalDateTime now = LocalDateTime.now(clock);
        RefreshToken token = repository.findByTokenHash(SecureTokens.sha256(rawToken))
                .orElseThrow(AuthException::invalidRefreshToken);

        if (token.isRevoked()) {
            log.warn("Reused refresh token for user {}: ending all their sessions", token.getUser().getId());
            repository.revokeAllForUser(token.getUser().getId(), now);
            throw AuthException.invalidRefreshToken();
        }
        if (token.isExpiredAt(now)) {
            throw AuthException.invalidRefreshToken();
        }
        token.setRevokedAt(now);
        return new Rotation(token.getUser(), create(token.getUser()));
    }

    public void revokeAllForUser(Long userId) {
        repository.revokeAllForUser(userId, LocalDateTime.now(clock));
    }

    /** Unknown or already used tokens are ignored. */
    public void revoke(String rawToken) {
        repository.findByTokenHash(SecureTokens.sha256(rawToken))
                .filter(token -> !token.isRevoked())
                .ifPresent(token -> token.setRevokedAt(LocalDateTime.now(clock)));
    }
}
