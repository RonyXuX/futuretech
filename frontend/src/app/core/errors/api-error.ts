import { HttpErrorResponse } from '@angular/common/http';

/**
 * Every failed API call reaches components in this one shape (errorInterceptor converts it), so no page
 * has to understand HTTP or the backend's Problem Details format.
 */
export interface ApiError {
  /** HTTP status; 0 means the server didn't answer at all. */
  status: number;
  /** One sentence for the customer. */
  message: string;
  /** 400 validation errors: field name -> message, for showing next to each form field. */
  fieldErrors: Record<string, string>;
  /** 409/422: every reason at once (e.g. each cart item that's out of stock). */
  problems: string[];
  /** 423/429: seconds until trying again makes sense, from the Retry-After header. */
  retryAfterSeconds: number | null;
}

/** The backend's error body (RFC 9457 Problem Details) plus our two extra properties. */
interface ProblemDetail {
  detail?: string;
  errors?: Record<string, string>;
  problems?: string[];
}

const FALLBACK_MESSAGES: Record<number, string> = {
  400: 'Some fields are invalid.',
  401: 'Please log in to continue.',
  403: "You don't have permission to do this.",
  404: "We couldn't find that.",
  429: 'Too many requests. Please wait a moment and try again.',
};

const SERVER_ERROR = 'Something went wrong on our side. Please try again.';
const NO_CONNECTION = "Can't reach FutureTech right now. Check your connection and try again.";
const SERVER_UNREACHABLE = 'FutureTech is not available right now. Please try again in a few minutes.';

export function toApiError(response: HttpErrorResponse): ApiError {
  const body = isProblemDetail(response.error) ? response.error : {};
  return {
    status: response.status,
    message: messageFor(response.status, body),
    fieldErrors: body.errors ?? {},
    problems: body.problems ?? [],
    retryAfterSeconds: retryAfter(response),
  };
}

export function isApiError(value: unknown): value is ApiError {
  return typeof value === 'object' && value !== null && 'status' in value && 'message' in value
    && 'fieldErrors' in value;
}

function messageFor(status: number, body: ProblemDetail): string {
  if (status === 0) {
    return NO_CONNECTION;
  }
  // 502/504 come from the proxy in front of the backend: the backend itself is down or not answering
  if (status === 502 || status === 504) {
    return SERVER_UNREACHABLE;
  }
  // The backend writes its messages for customers, except a 5xx, which never explains our internals
  if (status >= 500 && status !== 503) {
    return SERVER_ERROR;
  }
  return body.detail?.trim() || FALLBACK_MESSAGES[status] || SERVER_ERROR;
}

function retryAfter(response: HttpErrorResponse): number | null {
  const header = response.headers?.get('Retry-After');
  const seconds = header === null || header === undefined ? NaN : Number(header);
  return Number.isFinite(seconds) ? seconds : null;
}

function isProblemDetail(body: unknown): body is ProblemDetail {
  return typeof body === 'object' && body !== null;
}
