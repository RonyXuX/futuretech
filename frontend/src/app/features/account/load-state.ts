import { Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, Observable, of, startWith } from 'rxjs';
import { isApiError } from '../../core/errors/api-error';

export type LoadState<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

/** Loads once and tells the template what to show. Call it in a field initializer (it uses toSignal). */
export function loadState<T>(source: Observable<T>, fallbackMessage: string): Signal<LoadState<T>> {
  return toSignal(
    source.pipe(
      map((value): LoadState<T> => ({ status: 'ready', value })),
      catchError((error: unknown) => of<LoadState<T>>({
        status: 'error',
        message: isApiError(error) ? error.message : fallbackMessage,
      })),
      startWith<LoadState<T>>({ status: 'loading' }),
    ),
    { initialValue: { status: 'loading' } },
  );
}
