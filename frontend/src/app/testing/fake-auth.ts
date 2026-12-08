import { computed, signal } from '@angular/core';
import { AuthService } from '../core/auth/auth.service';
import { User } from '../core/models/auth';

/**
 * A stand-in for AuthService in component tests: who is logged in is a signal the test sets
 * (fakeAuth.user.set(...)). Plain code (no vi), because the app build compiles this folder too.
 */
export function fakeAuth(userId: number | null = null) {
  const user = signal<Pick<User, 'id'> | null>(userId === null ? null : { id: userId });
  return {
    user,
    isLoggedIn: computed(() => user() !== null),
    isAdmin: computed(() => false),
    isStaff: computed(() => false),
    isStoreTeam: computed(() => false),
  };
}

export type FakeAuth = ReturnType<typeof fakeAuth>;

export function provideFakeAuth(auth: FakeAuth) {
  return { provide: AuthService, useValue: auth };
}
