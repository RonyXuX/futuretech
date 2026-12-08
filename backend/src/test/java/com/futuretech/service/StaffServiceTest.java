package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import com.futuretech.dto.admin.CreateStaffRequest;
import com.futuretech.dto.admin.StaffDto;
import com.futuretech.entity.User;
import com.futuretech.entity.enums.Role;
import com.futuretech.exception.AuthException;
import com.futuretech.exception.ResourceNotFoundException;
import com.futuretech.repository.PasswordResetTokenRepository;
import com.futuretech.repository.UserRepository;
import com.futuretech.service.auth.RefreshTokenService;

class StaffServiceTest {

    private final UserRepository userRepository = mock(UserRepository.class);
    private final RefreshTokenService refreshTokenService = mock(RefreshTokenService.class);
    private final PasswordResetTokenRepository resetTokens = mock(PasswordResetTokenRepository.class);
    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder(4);
    private final StaffService service = new StaffService(userRepository, passwordEncoder, refreshTokenService,
            resetTokens, Clock.fixed(Instant.parse("2026-12-08T12:00:00Z"), ZoneOffset.UTC));

    @Test
    void create_makesAStaffAccount_withAHashedPassword_andTheEmailNormalized() {
        when(userRepository.save(any(User.class))).thenAnswer(call -> call.getArgument(0));

        StaffDto staff = service.createStaff(new CreateStaffRequest(" Nour@FutureTech.com ", "Temp1pass!", " Nour ", "Saad"));

        assertThat(staff.email()).isEqualTo("nour@futuretech.com");
        assertThat(staff.firstName()).isEqualTo("Nour");
        assertThat(staff.enabled()).isTrue();
        verify(userRepository).save(org.mockito.ArgumentMatchers.argThat(u -> u.getRole() == Role.STAFF
                && passwordEncoder.matches("Temp1pass!", u.getPasswordHash())
                && !u.getPasswordHash().equals("Temp1pass!")));
    }

    @Test
    void create_emailAlreadyUsed_is409() {
        when(userRepository.existsByEmail("lina@example.com")).thenReturn(true);

        assertThatThrownBy(() -> service.createStaff(new CreateStaffRequest("lina@example.com", "Temp1pass!", "L", "H")))
                .isInstanceOfSatisfying(AuthException.class, ex -> assertThat(ex.getStatus()).isEqualTo(HttpStatus.CONFLICT));
        verify(userRepository, never()).save(any());
    }

    @Test
    void disable_endsEverySession_andCancelsResetLinks() {
        User nour = staff(8L);
        when(userRepository.findById(8L)).thenReturn(Optional.of(nour));

        StaffDto result = service.setEnabled(8L, false);

        assertThat(result.enabled()).isFalse();
        verify(refreshTokenService).revokeAllForUser(8L);
        verify(resetTokens).cancelAllForUser(eq(8L), any());
    }

    @Test
    void enable_again_doesNotTouchSessions() {
        User nour = staff(8L);
        nour.setEnabled(false);
        when(userRepository.findById(8L)).thenReturn(Optional.of(nour));

        assertThat(service.setEnabled(8L, true).enabled()).isTrue();
        verify(refreshTokenService, never()).revokeAllForUser(any());
    }

    @Test
    void customersAndTheAdminCantBeSwitchedOff() {
        User customer = staff(3L);
        customer.setRole(Role.CUSTOMER);
        when(userRepository.findById(3L)).thenReturn(Optional.of(customer));

        assertThatThrownBy(() -> service.setEnabled(3L, false)).isInstanceOf(ResourceNotFoundException.class);
        assertThat(customer.getEnabled()).isTrue();
    }

    private static User staff(Long id) {
        User u = new User();
        u.setId(id);
        u.setEmail("nour@futuretech.com");
        u.setFirstName("Nour");
        u.setLastName("Saad");
        u.setRole(Role.STAFF);
        return u;
    }
}
