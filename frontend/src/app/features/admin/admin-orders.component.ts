import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, input, numberAttribute } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { AdminService } from '../../core/api/admin.service';
import { isApiError } from '../../core/errors/api-error';
import { AdminOrderSummary } from '../../core/models/admin';
import { ORDER_STATUS_TEXT, OrderStatus } from '../../core/models/order';
import { PageResponse } from '../../core/models/page';

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; page: PageResponse<AdminOrderSummary> };

const STATUSES = Object.keys(ORDER_STATUS_TEXT) as OrderStatus[];

/** /admin/orders?status=&page=: every customer's orders, newest first. The URL holds the filter and page. */
@Component({
  selector: 'app-admin-orders',
  imports: [CurrencyPipe, DatePipe, RouterLink, MatIconModule],
  templateUrl: './admin-orders.component.html',
  styleUrl: './admin-orders.component.scss',
})
export class AdminOrdersComponent {
  private readonly admin = inject(AdminService);

  /** An unknown status in a hand-edited URL is ignored (= all). */
  readonly status = input(null, {
    transform: (v: unknown): OrderStatus | null => STATUSES.includes(v as OrderStatus) ? v as OrderStatus : null,
  });
  readonly page = input(0, { transform: (v: unknown) => Math.max(0, numberAttribute(v, 0)) });

  readonly statuses = STATUSES;
  readonly statusText = ORDER_STATUS_TEXT;

  private readonly query = computed(() => ({ status: this.status(), page: this.page() }));

  readonly state = toSignal(
    toObservable(this.query).pipe(
      switchMap(({ status, page }) => this.admin.listOrders(status, page).pipe(
        map((p): ListState => ({ status: 'ready', page: p })),
        catchError((error: unknown) => of<ListState>({
          status: 'error', message: isApiError(error) ? error.message : "Couldn't load the orders.",
        })),
        startWith<ListState>({ status: 'loading' }),
      )),
    ),
    { initialValue: { status: 'loading' } as ListState },
  );

  /** Picking a status starts again at the first page. */
  statusParams(status: OrderStatus | null) {
    return { status, page: null };
  }

  pageParams(page: number) {
    return { page: page === 0 ? null : page };
  }
}
