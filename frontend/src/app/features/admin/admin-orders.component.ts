import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, numberAttribute } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import { AdminService } from '../../core/api/admin.service';
import { isApiError } from '../../core/errors/api-error';
import { AdminOrderSummary } from '../../core/models/admin';
import { ORDER_STATUS_TEXT, OrderStatus } from '../../core/models/order';
import { PageResponse } from '../../core/models/page';
import { KEEP_SCROLL } from '../../core/scroll/scroll-handling';
import { SkeletonComponent } from '../../shared/skeleton.component';

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; page: PageResponse<AdminOrderSummary> };

const STATUSES = Object.keys(ORDER_STATUS_TEXT) as OrderStatus[];

/** /admin/orders?status=&search=&page=: every customer's orders, newest first. The URL holds the filters and page. */
@Component({
  selector: 'app-admin-orders',
  imports: [SkeletonComponent, CurrencyPipe, DatePipe, ReactiveFormsModule, RouterLink, MatIconModule],
  templateUrl: './admin-orders.component.html',
  styleUrl: './admin-orders.component.scss',
})
export class AdminOrdersComponent {
  private readonly admin = inject(AdminService);
  private readonly router = inject(Router);

  /** An unknown status in a hand-edited URL is ignored (= all). */
  readonly status = input(null, {
    transform: (v: unknown): OrderStatus | null => STATUSES.includes(v as OrderStatus) ? v as OrderStatus : null,
  });
  readonly search = input<string>();
  readonly page = input(0, { transform: (v: unknown) => Math.max(0, numberAttribute(v, 0)) });

  readonly statuses = STATUSES;
  readonly statusText = ORDER_STATUS_TEXT;

  readonly searchBox = new FormControl('', { nonNullable: true });

  private readonly query = computed(() => ({ status: this.status(), search: this.search()?.trim() || null, page: this.page() }));

  readonly state = toSignal(
    toObservable(this.query).pipe(
      switchMap(({ status, search, page }) => this.admin.listOrders(status, search, page).pipe(
        map((p): ListState => ({ status: 'ready', page: p })),
        catchError((error: unknown) => of<ListState>({
          status: 'error', message: isApiError(error) ? error.message : "Couldn't load the orders.",
        })),
        startWith<ListState>({ status: 'loading' }),
      )),
    ),
    { initialValue: { status: 'loading' } as ListState },
  );

  constructor() {
    // the same URL <-> box wiring as the shop's search
    effect(() => {
      const fromUrl = this.search() ?? '';
      if (this.searchBox.value !== fromUrl) {
        this.searchBox.setValue(fromUrl, { emitEvent: false });
      }
    });
    this.searchBox.valueChanges
      .pipe(debounceTime(300), map((v) => v.trim()), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((search) => void this.router.navigate(['/admin/orders'], {
        queryParams: { search: search || null, page: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
        state: KEEP_SCROLL,
      }));
  }

  /** Picking a status keeps the search and starts again at the first page. */
  statusParams(status: OrderStatus | null) {
    return { status, page: null };
  }

  pageParams(page: number) {
    return { page: page === 0 ? null : page };
  }
}
