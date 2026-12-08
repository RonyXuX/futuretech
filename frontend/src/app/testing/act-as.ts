import { computed } from '@angular/core';
import { AuthService } from '../core/auth/auth.service';
import { Role } from '../core/models/auth';

/**
 * Makes the real AuthService answer as if `role` were logged in (isAdmin / isStaff / isStoreTeam), for
 * admin-area tests. Call it before creating the component: components read these signals when built.
 * Plain code (no vi), because the app build compiles this folder too.
 */
export function actAs(auth: AuthService, role: Role): void {
  Object.assign(auth, {
    isAdmin: computed(() => role === 'ADMIN'),
    isStaff: computed(() => role === 'STAFF'),
    isStoreTeam: computed(() => role !== 'CUSTOMER'),
  });
}
