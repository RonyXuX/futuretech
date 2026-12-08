package com.futuretech.dto.admin;

import java.time.LocalDateTime;

import com.futuretech.entity.User;

/** One staff account in the admin's list. No password hash, lock or token data. */
public record StaffDto(Long id, String email, String firstName, String lastName, boolean enabled,
                       LocalDateTime createdAt) {

    public static StaffDto from(User u) {
        return new StaffDto(u.getId(), u.getEmail(), u.getFirstName(), u.getLastName(), u.getEnabled(),
                u.getCreatedAt());
    }
}
