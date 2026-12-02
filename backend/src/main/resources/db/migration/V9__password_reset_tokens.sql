-- V9: "forgot password" links.
-- Like refresh tokens, only a SHA-256 hash is stored: a leaked table gives no working links.
-- A link works once (used_at set) and only until expires_at; asking again cancels older links.
CREATE TABLE password_reset_tokens (
    id          BIGSERIAL   PRIMARY KEY,
    user_id     BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  VARCHAR(64) NOT NULL UNIQUE,     -- SHA-256 as 64 hex characters
    expires_at  TIMESTAMP   NOT NULL,
    created_at  TIMESTAMP   NOT NULL,
    used_at     TIMESTAMP                        -- null = not used and not cancelled
);
CREATE INDEX idx_password_reset_tokens_user ON password_reset_tokens(user_id);
