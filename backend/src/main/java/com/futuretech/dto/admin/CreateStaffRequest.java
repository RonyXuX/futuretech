package com.futuretech.dto.admin;

import com.futuretech.dto.auth.StrongPassword;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The password is a temporary one the admin tells the employee; they change it in My profile. */
public record CreateStaffRequest(
        @NotBlank @Email @Size(max = 255)
        String email,

        @StrongPassword
        String password,

        @NotBlank @Size(max = 100)
        String firstName,

        @NotBlank @Size(max = 100)
        String lastName) {
}
