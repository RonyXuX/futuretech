import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { adminGuard, adminOnlyGuard, authGuard, guestGuard, safeReturnUrl } from './auth.guards';
import { AuthService } from './auth.service';

describe('auth guards', () => {
  let loggedIn: boolean;
  let admin: boolean;
  let staff: boolean;

  beforeEach(() => {
    loggedIn = false;
    admin = false;
    staff = false;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: {
          isLoggedIn: () => loggedIn, isAdmin: () => admin, isStoreTeam: () => admin || staff,
        } },
      ],
    });
  });

  function run(guard: typeof authGuard, url = '/forge/recommend'): true | string {
    const result = TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));
    return result === true ? true : TestBed.inject(Router).serializeUrl(result as UrlTree);
  }

  it('authGuard: a guest goes to log in and comes back afterwards', () => {
    expect(run(authGuard)).toBe('/login?returnUrl=%2Fforge%2Frecommend');
    loggedIn = true;
    expect(run(authGuard)).toBe(true);
  });

  it('adminGuard: admin and staff; a customer goes home, a guest logs in first', () => {
    expect(run(adminGuard, '/admin')).toBe('/login?returnUrl=%2Fadmin');
    loggedIn = true;
    expect(run(adminGuard, '/admin')).toBe('/');
    staff = true;
    expect(run(adminGuard, '/admin')).toBe(true);
    staff = false;
    admin = true;
    expect(run(adminGuard, '/admin')).toBe(true);
  });

  it('adminOnlyGuard: staff go back to the admin overview', () => {
    loggedIn = true;
    staff = true;
    expect(run(adminOnlyGuard, '/admin/staff')).toBe('/admin');
    staff = false;
    admin = true;
    expect(run(adminOnlyGuard, '/admin/staff')).toBe(true);
  });

  it('guestGuard: someone logged in skips the login and register pages', () => {
    expect(run(guestGuard)).toBe(true);
    loggedIn = true;
    expect(run(guestGuard)).toBe('/');
  });
});

describe('safeReturnUrl', () => {
  it('keeps a path inside this site', () => {
    expect(safeReturnUrl('/shop?category=desktops')).toBe('/shop?category=desktops');
  });

  it('never sends a fresh login to another site', () => {
    expect(safeReturnUrl('https://evil.example')).toBe('/');
    expect(safeReturnUrl('//evil.example')).toBe('/');
    expect(safeReturnUrl('/\\evil.example')).toBe('/');
    expect(safeReturnUrl('javascript:alert(1)')).toBe('/');
  });

  it('missing, or the login/register page itself, goes home', () => {
    expect(safeReturnUrl(undefined)).toBe('/');
    expect(safeReturnUrl('')).toBe('/');
    expect(safeReturnUrl('/login?returnUrl=%2Fshop')).toBe('/');
    expect(safeReturnUrl('/register')).toBe('/');
  });
});
