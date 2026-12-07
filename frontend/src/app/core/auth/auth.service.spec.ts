import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { errorInterceptor } from '../errors/error.interceptor';
import { NotifyService } from '../errors/notify.service';
import { User } from '../models/auth';
import { authResponse, SARA } from '../../testing/auth-fixtures';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let auth: AuthService;
  let backend: HttpTestingController;
  let popups: string[];

  beforeEach(() => {
    popups = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: NotifyService, useValue: { error: (m: string) => popups.push(m), success: () => undefined } },
      ],
    });
    auth = TestBed.inject(AuthService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('logging in keeps the user and the token (in memory)', () => {
    let loggedIn: User | undefined;
    auth.login({ email: 'sara.mansour@example.com', password: 'secret123' }).subscribe((u) => (loggedIn = u));

    backend.expectOne('/api/auth/login').flush(authResponse('token-1'));

    expect(loggedIn?.firstName).toBe('Sara');
    expect(auth.isLoggedIn()).toBe(true);
    expect(auth.isAdmin()).toBe(false);
    expect(auth.accessToken()).toBe('token-1');
  });

  it('a wrong password is for the form to show: no pop-up, still logged out', () => {
    let failed = false;
    auth.login({ email: 'x@example.com', password: 'wrong' }).subscribe({ error: () => (failed = true) });

    backend.expectOne('/api/auth/login').flush({ detail: 'Invalid email or password' },
      { status: 401, statusText: 'Unauthorized' });

    expect(failed).toBe(true);
    expect(popups).toEqual([]);
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('registering logs the new customer in straight away', () => {
    auth.register({ email: 'new@example.com', password: 'secret123', firstName: 'New', lastName: 'Person', phone: null })
      .subscribe();

    backend.expectOne('/api/auth/register').flush(authResponse('token-2', { ...SARA, firstName: 'New' }));

    expect(auth.user()?.firstName).toBe('New');
  });

  it('several callers needing a new token at once share ONE refresh', () => {
    const tokens: (string | null)[] = [];
    auth.refresh().subscribe((t) => tokens.push(t));
    auth.refresh().subscribe((t) => tokens.push(t));
    auth.refresh().subscribe((t) => tokens.push(t));

    backend.expectOne('/api/auth/refresh').flush(authResponse('fresh'));   // fails if there were 3 requests

    expect(tokens).toEqual(['fresh', 'fresh', 'fresh']);
    expect(auth.accessToken()).toBe('fresh');
  });

  it('a later refresh is a new request again', () => {
    auth.refresh().subscribe();
    backend.expectOne('/api/auth/refresh').flush(authResponse('first'));

    auth.refresh().subscribe();
    backend.expectOne('/api/auth/refresh').flush(authResponse('second'));

    expect(auth.accessToken()).toBe('second');
  });

  it('no valid refresh cookie: logged out, null, and no error pop-up (a guest is normal)', async () => {
    const restored = auth.restoreSession();
    backend.expectOne('/api/auth/refresh').flush({ detail: 'Session expired' }, { status: 401, statusText: 'x' });
    await restored;

    expect(auth.isLoggedIn()).toBe(false);
    expect(popups).toEqual([]);
  });

  it('a refresh cookie from an earlier visit logs the customer back in at startup', async () => {
    const restored = auth.restoreSession();
    backend.expectOne('/api/auth/refresh').flush(authResponse('restored'));
    await restored;

    expect(auth.user()?.email).toBe('sara.mansour@example.com');
  });

  it('logging out tells the server, forgets the session and goes home', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    auth.login({ email: 'a@example.com', password: 'secret123' }).subscribe();
    backend.expectOne('/api/auth/login').flush(authResponse('t'));

    auth.logout();
    backend.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });

    expect(auth.isLoggedIn()).toBe(false);
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('forgot password: sends just the email, no pop-up on errors (the page shows them)', () => {
    auth.forgotPassword('rami@example.com').subscribe({ error: () => undefined });

    const call = backend.expectOne('/api/auth/forgot-password');
    expect(call.request.body).toEqual({ email: 'rami@example.com' });
    call.flush({ detail: 'slow down' }, { status: 429, statusText: 'x' });
    expect(popups).toEqual([]);
  });

  it('a password reset ends the session in this browser too (the server ended all of them)', () => {
    auth.login({ email: 'a@example.com', password: 'secret123' }).subscribe();
    backend.expectOne('/api/auth/login').flush(authResponse('t'));

    auth.resetPassword('link-token', 'New1password').subscribe();
    const call = backend.expectOne('/api/auth/reset-password');
    expect(call.request.body).toEqual({ token: 'link-token', newPassword: 'New1password' });
    call.flush(null, { status: 204, statusText: 'No Content' });

    expect(auth.isLoggedIn()).toBe(false);
  });

  it('saving the profile updates the user shown in the top bar', () => {
    auth.login({ email: 'a@example.com', password: 'secret123' }).subscribe();
    backend.expectOne('/api/auth/login').flush(authResponse('t'));

    auth.updateProfile({ firstName: 'Sarah', lastName: 'M', phone: null }).subscribe();
    const call = backend.expectOne('/api/me');
    expect(call.request.method).toBe('PUT');
    call.flush({ ...SARA, firstName: 'Sarah', lastName: 'M', phone: null });

    expect(auth.user()?.firstName).toBe('Sarah');
    expect(auth.isLoggedIn()).toBe(true);
  });

  it('changing the password ends the session here too (the server logged out every device)', () => {
    auth.login({ email: 'a@example.com', password: 'secret123' }).subscribe();
    backend.expectOne('/api/auth/login').flush(authResponse('t'));

    auth.changePassword('secret123', 'New1password').subscribe();
    const call = backend.expectOne('/api/me/password');
    expect(call.request.body).toEqual({ currentPassword: 'secret123', newPassword: 'New1password' });
    call.flush(null, { status: 204, statusText: 'No Content' });

    expect(auth.isLoggedIn()).toBe(false);
    expect(popups).toEqual([]);
  });

  it('an admin is recognised', () => {
    auth.login({ email: 'admin@example.com', password: 'secret123' }).subscribe();
    backend.expectOne('/api/auth/login').flush(authResponse('t', { ...SARA, role: 'ADMIN' }));

    expect(auth.isAdmin()).toBe(true);
  });
});
