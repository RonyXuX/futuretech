package com.futuretech.repository;

import java.time.LocalDateTime;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.futuretech.entity.PasswordResetToken;

public interface PasswordResetTokenRepository extends JpaRepository<PasswordResetToken, Long> {

    Optional<PasswordResetToken> findByTokenHash(String tokenHash);

    /** Used to ignore repeated requests, so nobody can flood someone's inbox. */
    boolean existsByUserIdAndUsedAtIsNullAndCreatedAtAfter(Long userId, LocalDateTime since);

    @Modifying
    @Query("UPDATE PasswordResetToken t SET t.usedAt = :now WHERE t.user.id = :userId AND t.usedAt IS NULL")
    int cancelAllForUser(@Param("userId") Long userId, @Param("now") LocalDateTime now);
}
