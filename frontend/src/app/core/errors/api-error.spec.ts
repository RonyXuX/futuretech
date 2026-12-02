import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { isApiError, toApiError } from './api-error';

function response(status: number, error: unknown, headers?: Record<string, string>): HttpErrorResponse {
  return new HttpErrorResponse({ status, error, headers: new HttpHeaders(headers ?? {}) });
}

describe('toApiError', () => {
  it('uses the backend message, field errors and problems', () => {
    const error = toApiError(response(409, {
      detail: "Some items in your cart can't be ordered.",
      problems: ['RTX 5070: only 2 left in stock (you asked for 3).'],
    }));

    expect(error.status).toBe(409);
    expect(error.message).toBe("Some items in your cart can't be ordered.");
    expect(error.problems).toEqual(['RTX 5070: only 2 left in stock (you asked for 3).']);
    expect(error.fieldErrors).toEqual({});
  });

  it('keeps validation errors per field, for the form to show next to each field', () => {
    const error = toApiError(response(400, {
      detail: 'Some fields are invalid.',
      errors: { email: 'must be a well-formed email address', password: 'is too short' },
    }));

    expect(error.fieldErrors['email']).toBe('must be a well-formed email address');
    expect(error.fieldErrors['password']).toBe('is too short');
  });

  it('no answer from the server says so, instead of a technical error', () => {
    expect(toApiError(response(0, null)).message).toContain("Can't reach FutureTech");
  });

  it('never shows a 500 detail to the customer', () => {
    expect(toApiError(response(500, { detail: 'NullPointerException at line 42' })).message)
      .toBe('Something went wrong on our side. Please try again.');
  });

  it('a 502 or 504 from the proxy: the server is down, not "something went wrong"', () => {
    for (const status of [502, 504]) {
      expect(toApiError(response(status, 'Bad Gateway')).message)
        .toBe('FutureTech is not available right now. Please try again in a few minutes.');
    }
  });

  it('shows the 503 message, because ForgeAI explains its fallback there', () => {
    expect(toApiError(response(503, { detail: 'ForgeAI is unavailable right now.' })).message)
      .toBe('ForgeAI is unavailable right now.');
  });

  it('falls back to a clear message when the body has no detail', () => {
    expect(toApiError(response(404, 'Not Found')).message).toBe("We couldn't find that.");
    expect(toApiError(response(403, {})).message).toBe("You don't have permission to do this.");
  });

  it('reads Retry-After for 429 and 423', () => {
    expect(toApiError(response(429, {}, { 'Retry-After': '42' })).retryAfterSeconds).toBe(42);
    expect(toApiError(response(429, {})).retryAfterSeconds).toBeNull();
  });

  it('isApiError recognises the shape', () => {
    expect(isApiError(toApiError(response(400, {})))).toBe(true);
    expect(isApiError(new Error('boom'))).toBe(false);
    expect(isApiError(null)).toBe(false);
  });
});
