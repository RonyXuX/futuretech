import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Pages for logged-in customers: a guest is sent to log in, then brought back (?returnUrl). */
export const authGuard: CanActivateFn = (_route, state) => {
  if (inject(AuthService).isLoggedIn()) {
    return true;
  }
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/** The admin area (admin and staff): a customer goes home, a guest logs in first. */
export const adminGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isStoreTeam()) {
    return true;
  }
  return auth.isLoggedIn()
    ? router.createUrlTree(['/'])
    : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/**
 * Admin-only pages inside the admin area (staff accounts, new product). Staff go back to the admin
 * overview; the server refuses these calls to staff anyway (403), this only avoids a dead-end page.
 */
export const adminOnlyGuard: CanActivateFn = () =>
  inject(AuthService).isAdmin() ? true : inject(Router).createUrlTree(['/admin']);

/** Login and register: someone already logged in has nothing to do there. */
export const guestGuard: CanActivateFn = () =>
  inject(AuthService).isLoggedIn() ? inject(Router).createUrlTree(['/']) : true;

/**
 * Where to go after logging in. Only a path inside this site is accepted ("/forge/recommend"), never
 * "//evil.example" or "https://...": otherwise a crafted link could send a fresh login to another site.
 */
export function safeReturnUrl(returnUrl: string | null | undefined): string {
  if (!returnUrl || !returnUrl.startsWith('/') || returnUrl.startsWith('//') || returnUrl.startsWith('/\\')) {
    return '/';
  }
  // coming back to the login or register page itself would be pointless
  return /^\/(login|register)(\?|$|\/)/.test(returnUrl) ? '/' : returnUrl;
}
