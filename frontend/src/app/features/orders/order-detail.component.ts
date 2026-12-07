import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, input, numberAttribute } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { OrderService } from '../../core/api/order.service';
import { isApiError } from '../../core/errors/api-error';
import { Order, OrderStatus } from '../../core/models/order';

type OrderState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; order: Order };

const STATUS_TEXT: Record<OrderStatus, string> = {
  PLACED: 'Placed', SHIPPED: 'Shipped', DELIVERED: 'Delivered', CANCELLED: 'Cancelled',
};

/** /orders/:id (logged-in, own orders only): after checkout it opens with ?placed=true and says thank you. */
@Component({
  selector: 'app-order-detail',
  imports: [CurrencyPipe, DatePipe, RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './order-detail.component.html',
  styleUrl: './order-detail.component.scss',
})
export class OrderDetailComponent {
  private readonly orderService = inject(OrderService);

  readonly id = input.required({ transform: (v: unknown) => numberAttribute(v, 0) });
  /** Set by the checkout page right after the order was placed. */
  readonly placed = input(false, { transform: (v: unknown) => v === true || v === 'true' });

  readonly state = toSignal(
    toObservable(this.id).pipe(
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

  readonly statusText = computed(() => {
    const s = this.state();
    return s.status === 'ready' ? STATUS_TEXT[s.order.status] : '';
  });
}
