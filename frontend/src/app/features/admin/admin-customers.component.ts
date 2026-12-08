import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, numberAttribute } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import { AdminService } from '../../core/api/admin.service';
import { isApiError } from '../../core/errors/api-error';
import { AdminCustomerSummary } from '../../core/models/admin';
import { PageResponse } from '../../core/models/page';
import { KEEP_SCROLL } from '../../core/scroll/scroll-handling';
import { SkeletonComponent } from '../../shared/skeleton.component';

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; page: PageResponse<AdminCustomerSummary> };

/** /admin/customers?search=&page=: customer accounts, newest first, searchable by email or full name. */
@Component({
  selector: 'app-admin-customers',
  imports: [SkeletonComponent, DatePipe, ReactiveFormsModule, RouterLink, MatIconModule],
  templateUrl: './admin-customers.component.html',
  styleUrl: './admin-customers.component.scss',
})
export class AdminCustomersComponent {
  private readonly admin = inject(AdminService);
  private readonly router = inject(Router);

  readonly search = input<string>();
  readonly page = input(0, { transform: (v: unknown) => Math.max(0, numberAttribute(v, 0)) });

  readonly searchBox = new FormControl('', { nonNullable: true });

  private readonly query = computed(() => ({ search: this.search()?.trim() || null, page: this.page() }));

  readonly state = toSignal(
    toObservable(this.query).pipe(
      switchMap(({ search, page }) => this.admin.listCustomers(search, page).pipe(
        map((p): ListState => ({ status: 'ready', page: p })),
        catchError((error: unknown) => of<ListState>({
          status: 'error', message: isApiError(error) ? error.message : "Couldn't load the customers.",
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
      .subscribe((search) => void this.router.navigate(['/admin/customers'], {
        queryParams: { search: search || null, page: null },
        replaceUrl: true,
        state: KEEP_SCROLL,
      }));
  }

  pageParams(page: number) {
    return { page: page === 0 ? null : page };
  }
}
