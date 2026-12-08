import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';

/**
 * Sends the access token with every API call. When the server answers 401 because the token expired,
 * it gets a new one (AuthService.refresh, shared by all requests) and sends the same request once more.
 * If that isn't possible, the session is over and the customer is asked to log in.
 *
 * /api/auth/* is left alone: a 401 there means a wrong password, not an expired token.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith('/api/') || request.url.startsWith('/api/auth/')) {
    return next(request);
  }
  const auth = inject(AuthService);
  const token = auth.accessToken();

  return next(withToken(request, token)).pipe(
    catchError((error: unknown) => {
      // without a token there is nothing to renew: a guest simply needs to log in (errorInterceptor says so)
      if (!(error instanceof HttpErrorResponse) || error.status !== 401 || token === null) {
        return throwError(() => error);
      }
      // another request renewed the token while this one was on its way: use it, no second refresh
      const current = auth.accessToken();
      if (current !== null && current !== token) {
        return next(withToken(request, current));
      }
      return auth.refresh().pipe(
        switchMap((newToken) => {
          if (newToken === null) {
            auth.sessionExpired();
            return throwError(() => error);
          }
          return next(withToken(request, newToken));
        }),
      );
    }),
  );
};

function withToken(request: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  return token === null ? request : request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}
