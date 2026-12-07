import { DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSliderModule } from '@angular/material/slider';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { ProductService } from '../../core/api/product.service';
import { Category, ProductSort } from '../../core/models/product';
import { SliderRange, sliderRange } from './price-range';

/** URL changes the filters ask for; null removes that parameter from the URL. */
export type FilterChange = Partial<Record<'category' | 'brand' | 'minPrice' | 'maxPrice' | 'inStock' | 'sort',
  string | number | boolean | null>>;

export const SORT_OPTIONS: { value: ProductSort; label: string }[] = [
  { value: 'NEWEST', label: 'Newest' },
  { value: 'PRICE_ASC', label: 'Price: low to high' },
  { value: 'PRICE_DESC', label: 'Price: high to low' },
  { value: 'NAME', label: 'Name (A–Z)' },
  { value: 'PERFORMANCE', label: 'Performance' },
];

/**
 * The filter column on the left of the shop. It never filters anything itself: it tells the shop page
 * which URL parameters to change, and the shop page (which reads the URL) loads the products.
 */
@Component({
  selector: 'app-shop-filters',
  imports: [DecimalPipe, MatMenuModule, MatSliderModule, MatIconModule],
  templateUrl: './shop-filters.component.html',
  styleUrl: './shop-filters.component.scss',
})
export class ShopFiltersComponent {
  private readonly productService = inject(ProductService);

  /** The shop's categories, for the "All" tab's brand list (grouped by category). */
  readonly categories = input<Category[]>([]);
  readonly category = input<string>();
  readonly brand = input<string>();
  readonly minPrice = input<number>();
  readonly maxPrice = input<number>();
  readonly inStock = input(false);
  readonly sort = input<ProductSort>();

  readonly changed = output<FilterChange>();

  readonly sortOptions = SORT_OPTIONS;
  readonly sortLabel = computed(() => SORT_OPTIONS.find((o) => o.value === (this.sort() ?? 'NEWEST'))!.label);

  // In a category: only its brands (Processors lists AMD and Intel, not Logitech).
  // On "All" nothing is loaded here: the whole store has ~100 brands, so they are shown per category instead.
  readonly brands = toSignal(
    toObservable(this.category).pipe(
      switchMap((category) => category
        ? this.productService.getBrands(category).pipe(catchError(() => of([])))
        : of([])),
    ),
    { initialValue: [] as string[] },
  );

  /** "All" tab: the category opened in the brand list, and the brands loaded so far (each loaded once). */
  readonly openGroup = signal<string | null>(null);
  readonly groupBrands = signal<Record<string, string[]>>({});

  toggleGroup(slug: string): void {
    if (this.openGroup() === slug) {
      this.openGroup.set(null);
      return;
    }
    this.openGroup.set(slug);
    if (!this.groupBrands()[slug]) {
      this.productService.getBrands(slug).pipe(catchError(() => of([])))
        .subscribe((brands) => this.groupBrands.update((all) => ({ ...all, [slug]: brands })));
    }
  }

  /**
   * The slider's ends: the cheapest and the dearest product of the open category (two one-product
   * requests, sorted each way). Only the category moves them, so they don't jump while you filter.
   * undefined = still loading; null = nothing to slide over (empty category, or the prices couldn't load).
   */
  readonly range = toSignal(
    toObservable(this.category).pipe(
      switchMap((category) => forkJoin([
        this.productService.searchProducts({ category, sort: 'PRICE_ASC', size: 1 }),
        this.productService.searchProducts({ category, sort: 'PRICE_DESC', size: 1 }),
      ]).pipe(
        map(([cheap, dear]) => cheap.content.length === 0 ? null
          : sliderRange(cheap.content[0].price, dear.content[0].price)),
        catchError(() => of(null)),
      )),
    ),
  );   // no initialValue: it starts as undefined ("loading")

  /** Where the two handles are; follows the URL, and moves live while dragging. */
  readonly low = signal(0);
  readonly high = signal(0);

  constructor() {
    // Back button, "Clear all" or a shared link put the handles back where the URL says
    effect(() => {
      const range = this.range();
      if (range) {
        this.low.set(clamp(this.minPrice() ?? range.min, range));
        this.high.set(clamp(this.maxPrice() ?? range.max, range));
      }
    });
  }

  readonly priceActive = computed(() => this.minPrice() != null || this.maxPrice() != null);
  readonly anyActive = computed(() => !!this.brand() || this.priceActive() || this.inStock());

  /** Runs when a handle is let go. A handle left at its end means "no limit on that side". */
  applyPrice(): void {
    const range = this.range()!;
    this.changed.emit({
      minPrice: this.low() > range.min ? this.low() : null,
      maxPrice: this.high() < range.max ? this.high() : null,
    });
  }

  chooseSort(value: ProductSort): void {
    this.changed.emit({ sort: value === 'NEWEST' ? null : value });   // the default keeps the URL clean
  }

  clearAll(): void {
    this.changed.emit({ brand: null, minPrice: null, maxPrice: null, inStock: null });
  }
}

function clamp(value: number, range: SliderRange): number {
  return Math.min(range.max, Math.max(range.min, value));
}
