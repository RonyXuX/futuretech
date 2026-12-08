package com.futuretech.service;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.futuretech.dto.admin.CreateStaffRequest;
import com.futuretech.dto.admin.StaffDto;
import com.futuretech.entity.User;
import com.futuretech.entity.enums.Role;
import com.futuretech.exception.AuthException;
import com.futuretech.exception.ResourceNotFoundException;
import com.futuretech.repository.PasswordResetTokenRepository;
import com.futuretech.repository.UserRepository;
import com.futuretech.service.auth.AuthService;
import com.futuretech.service.auth.RefreshTokenService;

/**
 * Staff accounts, managed by the admin only (SecurityConfig). What staff may do is decided per endpoint in
 * SecurityConfig and in AdminOrderController / AdminDashboardController.
 */
@Service
public class StaffService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final RefreshTokenService refreshTokenService;
    private final PasswordResetTokenRepository resetTokenRepository;
    private final Clock clock;

    public StaffService(UserRepository userRepository, PasswordEncoder passwordEncoder,
                        RefreshTokenService refreshTokenService, PasswordResetTokenRepository resetTokenRepository,
                        Clock clock) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.refreshTokenService = refreshTokenService;
        this.resetTokenRepository = resetTokenRepository;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<StaffDto> listStaff() {
        return userRepository.findByRoleOrderByCreatedAtDescIdDesc(Role.STAFF).stream().map(StaffDto::from).toList();
    }

    @Transactional
    public StaffDto createStaff(CreateStaffRequest request) {
        String email = AuthService.normalize(request.email());
        if (userRepository.existsByEmail(email)) {
            throw AuthException.emailAlreadyUsed();
        }
        User user = new User();
        user.setEmail(email);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setFirstName(request.firstName().trim());
        user.setLastName(request.lastName().trim());
        user.setRole(Role.STAFF);
        return StaffDto.from(userRepository.save(user));
    }

    /**
     * Switching an account off also ends its sessions and cancels any password-reset link. Its access token
     * (max 15 minutes) can't be revoked, the same as on logout; after that it can't get a new one.
     */
    @Transactional
    public StaffDto setEnabled(Long id, boolean enabled) {
        User user = userRepository.findById(id)
                .filter(u -> u.getRole() == Role.STAFF)   // customers and the admin are never switched off
                .orElseThrow(() -> new ResourceNotFoundException("Staff account " + id + " not found"));
        user.setEnabled(enabled);
        if (!enabled) {
            refreshTokenService.revokeAllForUser(user.getId());
            resetTokenRepository.cancelAllForUser(user.getId(), LocalDateTime.now(clock));
        }
        return StaffDto.from(user);
    }
}
