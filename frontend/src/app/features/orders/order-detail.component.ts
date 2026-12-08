import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, input, numberAttribute, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { catchError, filter, finalize, map, of, startWith, switchMap, tap } from 'rxjs';
import { OrderService } from '../../core/api/order.service';
import { AuthService } from '../../core/auth/auth.service';
import { isApiError } from '../../core/errors/api-error';
import { Order, ORDER_STATUS_TEXT } from '../../core/models/order';
import { confirmAction } from '../../shared/confirm-dialog.component';
import { SkeletonComponent } from '../../shared/skeleton.component';

type OrderState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; order: Order };

/** /orders/:id (logged-in, own orders only): after checkout it opens with ?placed=true and says thank you. */
@Component({
  selector: 'app-order-detail',
  imports: [SkeletonComponent, CurrencyPipe, DatePipe, RouterLink, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './order-detail.component.html',
  styleUrl: './order-detail.component.scss',
})
export class OrderDetailComponent {
  private readonly orderService = inject(OrderService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly id = input.required({ transform: (v: unknown) => numberAttribute(v, 0) });
  /** Set by the checkout page right after the order was placed. */
  readonly placed = input(false, { transform: (v: unknown) => v === true || v === 'true' });

  /** The order as the cancel request returned it (status CANCELLED, no warranties); null = as loaded. */
  private readonly cancelled = signal<Order | null>(null);

  readonly state = toSignal(
    toObservable(this.id).pipe(
      tap(() => this.cancelled.set(null)),
      switchMap((id) => this.orderService.getOrder(id).pipe(
        map((order): OrderState => ({ status: 'ready', order })),
        catchError((error: unknown) => of<OrderState>(
          // someone else's order is a 404 too (backend), so it looks the same as one that doesn't exist
          isApiError(error) && (error.status === 404 || error.status === 400)
            ? { status: 'not-found' }
            : { status: 'error', message: isApiError(error) ? error.message : "Couldn't load this order." })),
        startWith<OrderState>({ status: 'loading' }),
      )),
    ),
    { initialValue: { status: 'loading' } as OrderState },
  );

  readonly order = computed(() => {
    const s = this.state();
    return this.cancelled() ?? (s.status === 'ready' ? s.order : null);
  });

  readonly statusText = computed(() => {
    const o = this.order();
    return o ? ORDER_STATUS_TEXT[o.status] : '';
  });

  readonly cancelling = signal(false);
  readonly cancelError = signal<string | null>(null);

  /** Only a PLACED order (not shipped yet) can be cancelled; the backend checks this too. */
  cancel(order: Order): void {
    confirmAction(this.dialog, {
      title: `Cancel order #${order.id}?`,
      message: `The order is cancelled and its ${order.pointsEarned} points are taken back. This can't be undone.`,
      confirm: 'Cancel order',
      cancel: 'Keep order',
    }).pipe(
      filter((yes) => yes === true),
      tap(() => {
        this.cancelling.set(true);
        this.cancelError.set(null);
      }),
      switchMap(() => this.orderService.cancelOrder(order.id).pipe(finalize(() => this.cancelling.set(false)))),
    ).subscribe({
      next: (updated) => {
        this.cancelled.set(updated);
        this.auth.reloadUser();   // the points in the top bar
        this.snackBar.open(`Order #${order.id} cancelled.`, 'OK', { duration: 5000 });
      },
      error: (error: unknown) =>
        this.cancelError.set(isApiError(error) ? error.message : "Couldn't cancel the order. Please try again."),
    });
  }
}
