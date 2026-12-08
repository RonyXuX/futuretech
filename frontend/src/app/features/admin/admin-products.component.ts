import { CurrencyPipe } from '@angular/common';
import { Component, computed, effect, inject, input, numberAttribute, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, finalize, map, of, startWith, switchMap } from 'rxjs';
import { AdminService } from '../../core/api/admin.service';
import { AuthService } from '../../core/auth/auth.service';
import { isApiError } from '../../core/errors/api-error';
import { AdminProductSummary, PRODUCT_TYPES } from '../../core/models/admin-product';
import { PageResponse } from '../../core/models/page';
import { KEEP_SCROLL } from '../../core/scroll/scroll-handling';
import { restock } from './restock-dialog.component';
import { SkeletonComponent } from '../../shared/skeleton.component';

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; page: PageResponse<AdminProductSummary> };

const CATEGORIES = PRODUCT_TYPES.map((t) => t.category);

/** /admin/products?search=&category=&active=&page=: every product, visible or hidden, newest first. */
@Component({
  selector: 'app-admin-products',
  imports: [SkeletonComponent, CurrencyPipe, ReactiveFormsModule, RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './admin-products.component.html',
  styleUrl: './admin-products.component.scss',
})
export class AdminProductsComponent {
  private readonly admin = inject(AdminService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  readonly isAdmin = inject(AuthService).isAdmin;

  readonly search = input<string>();
  /** Unknown values from a hand-edited URL are ignored. */
  readonly category = input(null, { transform: (v: unknown) => CATEGORIES.includes(v as string) ? v as string : null });
  readonly active = input(null, { transform: (v: unknown) => v === 'true' || v === true ? true : v === 'false' || v === false ? false : null });
  readonly page = input(0, { transform: (v: unknown) => Math.max(0, numberAttribute(v, 0)) });

  readonly types = PRODUCT_TYPES;
  readonly searchBox = new FormControl('', { nonNullable: true });

  /** Rows changed by Hide/Show or Restock since the page loaded (so the list updates without reloading). */
  private readonly toggled = signal(new Map<number, AdminProductSummary>());
  readonly busyId = signal<number | null>(null);

  private readonly query = computed(() => ({
    search: this.search()?.trim() || null, category: this.category(), active: this.active(), page: this.page(),
  }));

  readonly state = toSignal(
    toObservable(this.query).pipe(
      switchMap((q) => this.admin.listProducts(q).pipe(
        map((p): ListState => ({ status: 'ready', page: p })),
        catchError((error: unknown) => of<ListState>({
          status: 'error', message: isApiError(error) ? error.message : "Couldn't load the products.",
        })),
        startWith<ListState>({ status: 'loading' }),
      )),
    ),
    { initialValue: { status: 'loading' } as ListState },
  );

  constructor() {
    effect(() => {
      const fromUrl = this.search() ?? '';
      if (this.searchBox.value !== fromUrl) {
        this.searchBox.setValue(fromUrl, { emitEvent: false });
      }
    });
    this.searchBox.valueChanges
      .pipe(debounceTime(300), map((v) => v.trim()), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((search) => this.update({ search: search || null }, true));
  }

  row(product: AdminProductSummary): AdminProductSummary {
    return this.toggled().get(product.id) ?? product;
  }

  /** Any filter change goes back to page 1 and keeps the other filters. */
  update(changes: Record<string, string | boolean | null>, replaceUrl = false): void {
    void this.router.navigate(['/admin/products'], {
      queryParams: { ...changes, page: null },
      queryParamsHandling: 'merge',
      replaceUrl,
      state: KEEP_SCROLL,
    });
  }

  onCategory(event: Event): void {
    this.update({ category: (event.target as HTMLSelectElement).value || null });
  }

  pageParams(page: number) {
    return { page: page === 0 ? null : page };
  }

  restock(product: AdminProductSummary): void {
    restock(this.dialog, { productId: product.id, name: product.name, stockQuantity: product.stockQuantity })
      .subscribe((saved) => {
        if (saved) {
          this.toggled.update((m) => new Map(m).set(product.id,
            { ...product, stockQuantity: saved.stockQuantity, inStock: saved.stockQuantity > 0 }));
          this.snackBar.open(`"${saved.name}": ${saved.stockQuantity} in stock.`, 'OK', { duration: 4000 });
        }
      });
  }

  /** Reversible (Show again), so no "are you sure?". */
  toggleActive(product: AdminProductSummary): void {
    this.busyId.set(product.id);
    this.admin.setProductActive(product.id, !product.active).pipe(finalize(() => this.busyId.set(null))).subscribe({
      next: (saved) => {
        this.toggled.update((m) => new Map(m).set(product.id, { ...product, active: saved.active }));
        this.snackBar.open(`"${saved.name}" ${saved.active ? 'is visible in the shop again' : 'is hidden from the shop'}.`,
          'OK', { duration: 4000 });
      },
      error: (error: unknown) => this.snackBar.open(isApiError(error) ? error.message : "Couldn't change it.", 'OK',
        { duration: 5000 }),
    });
  }
}
