import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { toApiError } from './api-error';
import { NotifyService } from './notify.service';

/**
 * Set on a request whose page shows the error itself (e.g. a form that marks the wrong fields),
 * so the customer doesn't also get a pop-up with the same message:
 * http.post(url, body, { context: new HttpContext().set(SHOW_ERRORS_MYSELF, true) })
 */
export const SHOW_ERRORS_MYSELF = new HttpContextToken<boolean>(() => false);

/** Turns every HTTP error into an ApiError and, unless the page handles it, shows its message. */
export const errorInterceptor: HttpInterceptorFn = (request, next) => {
  const notify = inject(NotifyService);
  return next(request).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse)) {
        return throwError(() => error);
      }
      const apiError = toApiError(error);
      if (!request.context.get(SHOW_ERRORS_MYSELF)) {
        notify.error(apiError.message);
      }
      return throwError(() => apiError);
    }),
  );
};
