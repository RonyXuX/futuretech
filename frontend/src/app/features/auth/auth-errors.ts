import { AbstractControl, FormGroup } from '@angular/forms';
import { ApiError, isApiError } from '../../core/errors/api-error';

/** One sentence for the top of the login or register form. */
export function authErrorMessage(error: unknown): string {
  if (!isApiError(error)) {
    return 'Something went wrong. Please try again.';
  }
  switch (error.status) {
    case 401:
      return 'Email or password is incorrect.';
    case 423:
      return `Too many wrong passwords. Your account is locked, try again in ${waitText(error, 15 * 60)}.`;
    case 429:
      return `Too many attempts from your network. Try again in ${waitText(error, 60)}.`;
    default:
      return error.message;
  }
}

/**
 * A 400's field errors go next to their fields ("password: must contain a digit"). Returns false when
 * none of them matches a field of this form, so the caller shows the general message instead.
 */
export function showFieldErrors(error: unknown, form: FormGroup): boolean {
  if (!isApiError(error)) {
    return false;
  }
  let shown = false;
  for (const [field, message] of Object.entries(error.fieldErrors)) {
    const control: AbstractControl | null = form.get(field);
    if (control) {
      control.setErrors({ server: message });
      control.markAsTouched();
      shown = true;
    }
  }
  return shown;
}

function waitText(error: ApiError, fallbackSeconds: number): string {
  const seconds = error.retryAfterSeconds ?? fallbackSeconds;
  if (seconds < 90) {
    return `${seconds} seconds`;
  }
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}
