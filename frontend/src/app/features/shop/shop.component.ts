import { CurrencyPipe } from '@angular/common';
import { Component, computed, effect, inject, input, numberAttribute, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, map, of, scan, startWith, switchMap } from 'rxjs';
import { ProductService } from '../../core/api/product.service';
import { AddToCartService } from '../../core/cart/add-to-cart.service';
import { KEEP_SCROLL } from '../../core/scroll/scroll-handling';
import { toCartProduct } from '../../core/cart/cart.service';
import { isApiError } from '../../core/errors/api-error';
import { PageResponse } from '../../core/models/page';
import { ProductSort, ProductSummary } from '../../core/models/product';
import { FORGEAI_MODELS } from '../../core/models/forge-model';
import { ForgeModelsComponent } from './forge-models.component';
import { productIcon } from './product-icon';
import { FilterChange, ShopFiltersComponent, SORT_OPTIONS } from './shop-filters.component';
import { SkeletonComponent } from '../../shared/skeleton.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';

type ProductsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  // refreshing: these are the previous results, kept on screen (faded) while the new ones load
  | { status: 'ready'; page: PageResponse<ProductSummary>; refreshing?: boolean };

const PAGE_SIZE = 12;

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
  imports: [EmptyStateComponent, SkeletonComponent, CurrencyPipe, RouterLink, ReactiveFormsModule, ForgeModelsComponent, ShopFiltersComponent,
    MatIconModule, MatButtonModule],
  templateUrl: './shop.component.html',
  styleUrl: './shop.component.scss',
})
export class ShopComponent {
  private readonly productService = inject(ProductService);
  private readonly router = inject(Router);
  private readonly cart = inject(AddToCartService);
  readonly forgeModels = FORGEAI_MODELS;
  readonly keepScroll = KEEP_SCROLL;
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
      // a new filter keeps the current products on screen until the new ones arrive (no blink, no jump)
      scan((shown: ProductsState, next: ProductsState): ProductsState =>
        next.status === 'loading' && shown.status === 'ready' ? { ...shown, refreshing: true } : next),
    ),
    { initialValue: { status: 'loading' } as ProductsState },
  );

  readonly anyFilter = computed(() => {
    const q = this.query();
    return !!(q.search || q.brand || q.minPrice != null || q.maxPrice != null || q.inStock);
  });

  readonly searchBox = new FormControl('', { nonNullable: true });
  /** Narrow screens: the filter column is folded away behind a "Filters" button. */
  readonly filtersOpen = signal(false);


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
  }

  /** Changes some URL parameters and keeps the rest. Any filter change goes back to page 1. */
  update(changes: FilterChange | { search: string | null }, replaceUrl = false): void {
    void this.router.navigate(['/shop'], {
      queryParams: { ...changes, page: null },
      queryParamsHandling: 'merge',
      replaceUrl,
      state: KEEP_SCROLL,   // the customer stays where they are, next to the filter they just used
    });
  }

  retry(): void {
    this.attempt.update((n) => n + 1);
  }

  clearFilters(): void {
    this.update({ search: null, brand: null, minPrice: null, maxPrice: null, inStock: null });
  }

  // Changing category drops the filters that belong to the old one (its brand and prices),
  // keeps search, stock and sort. (Picking a brand from the All tab's list sets category + brand together.)
  categoryParams(slug: string | null) {
    return { category: slug, page: null, brand: null, minPrice: null, maxPrice: null };
  }

  pageParams(page: number) {
    return { page: page === 0 ? null : page };
  }

  addToCart(product: ProductSummary): void {
    this.cart.add(toCartProduct(product));
  }
}

function errorMessage(error: unknown): string {
  return isApiError(error) ? error.message : "Couldn't load products. Please try again.";
}
