import { CurrencyPipe } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, input, numberAttribute, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import { ProductService } from '../../core/api/product.service';
import { isApiError } from '../../core/errors/api-error';
import { PageResponse } from '../../core/models/page';
import { ProductSort, ProductSummary } from '../../core/models/product';
import { FORGEAI_MODELS, ForgeModelsComponent } from './forge-models.component';
import { productIcon } from './product-icon';
import { FilterChange, ShopFiltersComponent } from './shop-filters.component';

type ProductsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; page: PageResponse<ProductSummary> };

const PAGE_SIZE = 12;

export const SORT_OPTIONS: { value: ProductSort; label: string }[] = [
  { value: 'NEWEST', label: 'Newest' },
  { value: 'PRICE_ASC', label: 'Price: low to high' },
  { value: 'PRICE_DESC', label: 'Price: high to low' },
  { value: 'NAME', label: 'Name (A–Z)' },
  { value: 'PERFORMANCE', label: 'Performance' },
];

/** A price from the URL: a number of 0 or more, anything else is ignored (as if not there). */
function optionalPrice(value: unknown): number | undefined {
  const n = numberAttribute(value, NaN);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** A sort from the URL: only the backend's values, so a hand-edited URL can't cause a 400. */
function knownSort(value: unknown): ProductSort | undefined {
  return SORT_OPTIONS.find((o) => o.value === value)?.value;
}

@Component({
  selector: 'app-shop',
  imports: [CurrencyPipe, RouterLink, ReactiveFormsModule, ForgeModelsComponent, ShopFiltersComponent,
    MatFormFieldModule, MatInputModule, MatSelectModule, MatIconModule, MatButtonModule],
  templateUrl: './shop.component.html',
  styleUrl: './shop.component.scss',
})
export class ShopComponent {
  private readonly productService = inject(ProductService);
  private readonly router = inject(Router);
  readonly forgeModels = FORGEAI_MODELS;
  readonly sortOptions = SORT_OPTIONS;
  readonly productIcon = productIcon;

  // The URL (?category=&search=&brand=&minPrice=&maxPrice=&inStock=&sort=&page=) is the single source of
  // truth: tabs, filters, Back/Forward, reloads and shared links all show the same thing.
  readonly category = input<string>();
  readonly search = input<string>();
  readonly brand = input<string>();
  readonly minPrice = input(undefined, { transform: optionalPrice });
  readonly maxPrice = input(undefined, { transform: optionalPrice });
  readonly inStock = input(false, { transform: (v: unknown) => v === true || v === 'true' });
  readonly sort = input(undefined, { transform: knownSort });
  readonly page = input(0, { transform: (v: unknown) => Math.max(0, numberAttribute(v, 0)) });

  readonly categories = toSignal(
    this.productService.getCategories().pipe(catchError(() => of([]))),
    { initialValue: [] },
  );

  /** Bumped by "Try again": the URL hasn't changed, so this is what makes the request run again. */
  private readonly attempt = signal(0);

  private readonly query = computed(() => ({
    attempt: this.attempt(),
    category: this.category(),
    search: this.search()?.trim() || undefined,
    brand: this.brand(),
    minPrice: this.minPrice(),
    maxPrice: this.maxPrice(),
    inStock: this.inStock(),
    sort: this.sort(),
    page: this.page(),
    size: PAGE_SIZE,
  }));

  // switchMap cancels the previous request, so fast clicks can't show stale results.
  readonly state = toSignal(
    toObservable(this.query).pipe(
      // the ForgeAI Models tab shows its own list (ForgeModelsComponent), so no product request for it
      switchMap((q) => q.category === FORGEAI_MODELS ? of<ProductsState>({ status: 'loading' }) :
        this.productService.searchProducts(q).pipe(
          map((page): ProductsState => ({ status: 'ready', page })),
          catchError((error: unknown) => of<ProductsState>({ status: 'error', message: errorMessage(error) })),
          startWith<ProductsState>({ status: 'loading' }),
        ),
      ),
    ),
    { initialValue: { status: 'loading' } as ProductsState },
  );

  readonly anyFilter = computed(() => {
    const q = this.query();
    return !!(q.search || q.brand || q.minPrice != null || q.maxPrice != null || q.inStock);
  });

  readonly searchBox = new FormControl('', { nonNullable: true });
  /** Phones: the sidebar is folded away behind a "Filters" button. */
  readonly filtersOpen = signal(false);

  readonly justAdded = signal<number | null>(null);
  private addedTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    // URL -> box (Back button, "Clear filters"); box -> URL after a short pause in typing
    effect(() => {
      const fromUrl = this.search() ?? '';
      if (this.searchBox.value !== fromUrl) {
        this.searchBox.setValue(fromUrl, { emitEvent: false });
      }
    });
    this.searchBox.valueChanges
      .pipe(debounceTime(300), map((v) => v.trim()), distinctUntilChanged(), takeUntilDestroyed())
      // replaceUrl: one history entry per search, not one per pause in typing
      .subscribe((search) => this.update({ search: search || null }, true));

    inject(DestroyRef).onDestroy(() => clearTimeout(this.addedTimer));
  }

  /** Changes some URL parameters and keeps the rest. Any filter change goes back to page 1. */
  update(changes: FilterChange | Record<string, string | number | boolean | null>, replaceUrl = false): void {
    void this.router.navigate(['/shop'], {
      queryParams: { ...changes, page: null },
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }

  retry(): void {
    this.attempt.update((n) => n + 1);
  }

  clearFilters(): void {
    this.update({ search: null, brand: null, minPrice: null, maxPrice: null, inStock: null });
  }

  // Changing category drops the filters that belong to the old one (its brands and prices),
  // keeps search, stock and sort.
  categoryParams(slug: string | null) {
    return { category: slug, page: null, brand: null, minPrice: null, maxPrice: null };
  }

  pageParams(page: number) {
    return { page: page === 0 ? null : page };
  }

  // TODO (F3): no cart exists yet. This only shows a brief "Added ✓" on the button.
  addToCart(product: ProductSummary): void {
    clearTimeout(this.addedTimer);
    this.justAdded.set(product.id);
    this.addedTimer = setTimeout(() => this.justAdded.set(null), 1200);
  }
}

function errorMessage(error: unknown): string {
  return isApiError(error) ? error.message : "Couldn't load products. Please try again.";
}
