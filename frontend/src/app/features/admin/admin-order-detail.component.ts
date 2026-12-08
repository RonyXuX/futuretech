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
import { AdminService } from '../../core/api/admin.service';
import { AuthService } from '../../core/auth/auth.service';
import { isApiError } from '../../core/errors/api-error';
import { AdminOrder, NEXT_STATUSES } from '../../core/models/admin';
import { ORDER_STATUS_TEXT, OrderStatus } from '../../core/models/order';
import { ConfirmOptions, confirmAction } from '../../shared/confirm-dialog.component';
import { SkeletonComponent } from '../../shared/skeleton.component';

type OrderState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: AdminOrder };

/** The button for each move, and what the admin is asked before it (every move is final). */
const MOVES: Record<Exclude<OrderStatus, 'PLACED'>, { label: string; icon: string; ask: (o: AdminOrder) => ConfirmOptions }> = {
  SHIPPED: {
    label: 'Mark shipped', icon: 'local_shipping',
    ask: (o) => ({ title: `Mark order #${o.order.id} as shipped?`, danger: false, confirm: 'Mark shipped', cancel: 'Not yet',
      message: "After this the customer can't cancel it any more, and it can't go back to Placed." }),
  },
  DELIVERED: {
    label: 'Mark delivered', icon: 'inventory',
    ask: (o) => ({ title: `Mark order #${o.order.id} as delivered?`, danger: false, confirm: 'Mark delivered', cancel: 'Not yet',
      message: "This is the order's last step; it can't be changed afterwards." }),
  },
  CANCELLED: {
    label: 'Cancel order', icon: 'cancel',
    ask: (o) => ({ title: `Cancel order #${o.order.id}?`, confirm: 'Cancel order', cancel: 'Keep order',
      message: `The stock goes back, the warranties are removed and the ${o.order.pointsEarned} points are taken back `
        + `from ${o.customer.firstName} (never below 0). This can't be undone.` }),
  },
};

/** /admin/orders/:id: one order with its customer, and buttons for the moves its status allows. */
@Component({
  selector: 'app-admin-order-detail',
  imports: [SkeletonComponent, CurrencyPipe, DatePipe, RouterLink, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './admin-order-detail.component.html',
  styleUrl: './admin-order-detail.component.scss',
})
export class AdminOrderDetailComponent {
  private readonly admin = inject(AdminService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly isAdmin = inject(AuthService).isAdmin;

  readonly id = input.required({ transform: (v: unknown) => numberAttribute(v, 0) });

  readonly statusText = ORDER_STATUS_TEXT;
  readonly moves = MOVES;

  /** The order as the last status change returned it; null = as loaded. */
  private readonly changed = signal<AdminOrder | null>(null);

  readonly state = toSignal(
    toObservable(this.id).pipe(
      tap(() => this.changed.set(null)),
      switchMap((id) => this.admin.getOrder(id).pipe(
        map((value): OrderState => ({ status: 'ready', value })),
        catchError((error: unknown) => of<OrderState>(
          isApiError(error) && (error.status === 404 || error.status === 400)
            ? { status: 'not-found' }
            : { status: 'error', message: isApiError(error) ? error.message : "Couldn't load this order." })),
        startWith<OrderState>({ status: 'loading' }),
      )),
    ),
    { initialValue: { status: 'loading' } as OrderState },
  );

  readonly current = computed(() => {
    const s = this.state();
    return this.changed() ?? (s.status === 'ready' ? s.value : null);
  });

  readonly next = computed(() => {
    const c = this.current();
    const moves = c ? NEXT_STATUSES[c.order.status] as Exclude<OrderStatus, 'PLACED'>[] : [];
    // only the admin may cancel (stock, warranties and points change); the server refuses staff too
    return this.isAdmin() ? moves : moves.filter((to) => to !== 'CANCELLED');
  });

  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);

  move(current: AdminOrder, to: Exclude<OrderStatus, 'PLACED'>): void {
    confirmAction(this.dialog, MOVES[to].ask(current)).pipe(
      filter((yes) => yes === true),
      tap(() => {
        this.saving.set(true);
        this.saveError.set(null);
      }),
      switchMap(() => this.admin.changeOrderStatus(current.order.id, to).pipe(finalize(() => this.saving.set(false)))),
    ).subscribe({
      next: (updated) => {
        this.changed.set(updated);
        this.snackBar.open(`Order #${updated.order.id} is now ${ORDER_STATUS_TEXT[updated.order.status].toLowerCase()}.`,
          'OK', { duration: 5000 });
      },
      // 409: someone else (or the customer, cancelling) changed it first; the message says from what to what
      error: (error: unknown) =>
        this.saveError.set(isApiError(error) ? error.message : "Couldn't change the status. Please try again."),
    });
  }
}
