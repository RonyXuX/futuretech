package com.futuretech.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import com.futuretech.entity.User;
import com.futuretech.entity.enums.Role;
import com.futuretech.repository.UserRepository;

@ExtendWith(MockitoExtension.class)
class AdminAccountInitializerTest {

    @Mock private UserRepository userRepository;
    @Mock private PasswordEncoder passwordEncoder;

    @Test
    void createsTheAdmin_withALowercaseEmail_andAHashedPassword() {
        when(userRepository.findByEmail("admin@futuretech.test")).thenReturn(Optional.empty());
        when(passwordEncoder.encode("Secret#2026pw")).thenReturn("hashed");

        initializer(" Admin@FutureTech.test ", "Secret#2026pw").run(null);

        ArgumentCaptor<User> saved = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(saved.capture());
        assertThat(saved.getValue().getEmail()).isEqualTo("admin@futuretech.test");
        assertThat(saved.getValue().getPasswordHash()).isEqualTo("hashed");
        assertThat(saved.getValue().getRole()).isEqualTo(Role.ADMIN);
    }

    @Test
    void notConfigured_createsNothing() {
        initializer("", "").run(null);

        verify(userRepository, never()).save(any());
    }

    @Test
    void adminAlreadyThere_createsNothing() {
        when(userRepository.findByEmail("admin@futuretech.test")).thenReturn(Optional.of(user(Role.ADMIN)));

        initializer("admin@futuretech.test", "Secret#2026pw").run(null);

        verify(userRepository, never()).save(any());
    }

    @Test
    void emailTakenByACustomer_neverTurnsThatCustomerIntoAnAdmin() {
        User customer = user(Role.CUSTOMER);
        when(userRepository.findByEmail("admin@futuretech.test")).thenReturn(Optional.of(customer));

        initializer("admin@futuretech.test", "Secret#2026pw").run(null);

        verify(userRepository, never()).save(any());
        assertThat(customer.getRole()).isEqualTo(Role.CUSTOMER);
    }

    private AdminAccountInitializer initializer(String email, String password) {
        return new AdminAccountInitializer(userRepository, passwordEncoder, email, password);
    }

    private static User user(Role role) {
        User user = new User();
        user.setEmail("admin@futuretech.test");
        user.setRole(role);
        return user;
    }
}
