import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, finalize, firstValueFrom, map, Observable, of, shareReplay, tap } from 'rxjs';
import { showErrorsMyself } from '../errors/error.interceptor';
import { UpdateProfileRequest } from '../models/account';
import { AuthResponse, LoginRequest, RegisterRequest, User } from '../models/auth';

interface Session {
  accessToken: string;
  user: User;
}

/**
 * Who is logged in. The access token (15 min) is kept in memory only, never in localStorage, so a
 * malicious script can't read it from storage. The refresh token (7 days) is an HttpOnly cookie the
 * browser sends to /api/auth by itself; it is how a page reload, or an expired access token, gets a
 * new access token without logging in again.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly session = signal<Session | null>(null);
  readonly user = computed(() => this.session()?.user ?? null);
  readonly isLoggedIn = computed(() => this.session() !== null);
  readonly isAdmin = computed(() => this.user()?.role === 'ADMIN');
  readonly isStaff = computed(() => this.user()?.role === 'STAFF');
  /** Admin or staff: they work in the admin area and don't shop (no orders, warranties or points). */
  readonly isStoreTeam = computed(() => this.isAdmin() || this.isStaff());

  /** The refresh that is running now, shared by everyone who needs a new token at the same moment. */
  private refreshing: Observable<string | null> | null = null;

  accessToken(): string | null {
    return this.session()?.accessToken ?? null;
  }

  /** Errors (wrong password, account locked...) are shown by the login form, not as a pop-up. */
  login(request: LoginRequest): Observable<User> {
    return this.http.post<AuthResponse>('/api/auth/login', request, { context: showErrorsMyself() }).pipe(
      tap((response) => this.start(response)),
      map((response) => response.user),
    );
  }

  /** The backend logs a new customer in straight away, so registering starts a session too. */
  register(request: RegisterRequest): Observable<User> {
    return this.http.post<AuthResponse>('/api/auth/register', request, { context: showErrorsMyself() }).pipe(
      tap((response) => this.start(response)),
      map((response) => response.user),
    );
  }

  /** The server answers the same whether the email has an account or not. */
  forgotPassword(email: string): Observable<void> {
    return this.http.post<void>('/api/auth/forgot-password', { email }, { context: showErrorsMyself() });
  }

  /** Fetches the user again, e.g. after an order so the points in the top bar are up to date. */
  reloadUser(): void {
    this.http.get<User>('/api/me', { context: showErrorsMyself() }).subscribe({
      next: (user) => this.session.update((s) => s && { ...s, user }),
      error: () => undefined,   // only the points shown would be a little old; not worth an error
    });
  }

  /** Saves name and phone; the top bar shows the new name straight away. */
  updateProfile(request: UpdateProfileRequest): Observable<User> {
    return this.http.put<User>('/api/me', request, { context: showErrorsMyself() }).pipe(
      tap((user) => this.session.update((s) => s && { ...s, user })),
    );
  }

  /**
   * Needs the current password. The server then logs the account out on every device (someone who knew
   * the old password is thrown out too), so this browser's session ends as well.
   */
  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.http.put<void>('/api/me/password', { currentPassword, newPassword }, { context: showErrorsMyself() })
      .pipe(tap(() => this.session.set(null)));
  }

  /** The server logs the account out on every device, so this browser's session ends too. */
  resetPassword(token: string, newPassword: string): Observable<void> {
    return this.http.post<void>('/api/auth/reset-password', { token, newPassword }, { context: showErrorsMyself() })
      .pipe(tap(() => this.session.set(null)));
  }

  /** Ends the session here and on the server (which forgets the refresh cookie), then goes home. */
  logout(): void {
    this.http.post<void>('/api/auth/logout', null, { context: showErrorsMyself() })
      .pipe(finalize(() => {
        this.session.set(null);
        void this.router.navigateByUrl('/');
      }))
      .subscribe({ error: () => undefined });   // even if the server can't be reached, we're logged out here
  }

  /**
   * A new access token from the refresh cookie, or null if there is no valid session.
   * Only ONE refresh runs at a time: each refresh uses up the refresh token, and the backend treats a
   * used token that comes back as stolen and logs the user out everywhere. So when several requests
   * find their token expired at once, they all wait for the same refresh.
   */
  refresh(): Observable<string | null> {
    this.refreshing ??= this.http
      .post<AuthResponse>('/api/auth/refresh', null, { context: showErrorsMyself() })
      .pipe(
        map((response) => {
          this.start(response);
          return response.accessToken;
        }),
        catchError(() => {
          this.session.set(null);
          return of(null);
        }),
        finalize(() => (this.refreshing = null)),
        shareReplay(1),
      );
    return this.refreshing;
  }

  /** At startup: a refresh cookie from an earlier visit logs the customer back in. Never fails. */
  restoreSession(): Promise<void> {
    return firstValueFrom(this.refresh()).then(() => undefined);
  }

  /** The session ran out and couldn't be renewed: log in again, then come back to this page. */
  sessionExpired(): void {
    this.session.set(null);
    void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
  }

  private start(response: AuthResponse): void {
    this.session.set({ accessToken: response.accessToken, user: response.user });
  }
}
