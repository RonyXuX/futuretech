package com.futuretech.controller;

import org.springframework.security.core.Authentication;

/** For the few places where one endpoint lets staff do part of what the admin can. */
final class Roles {

    private Roles() {
    }

    static boolean isAdmin(Authentication auth) {
        return auth != null && auth.getAuthorities().stream().anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()));
    }
}
