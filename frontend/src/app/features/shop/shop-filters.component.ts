import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { catchError, of, switchMap } from 'rxjs';
import { ProductService } from '../../core/api/product.service';
import { Category, ProductSort } from '../../core/models/product';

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
  imports: [ReactiveFormsModule, MatMenuModule, MatIconModule],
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

  readonly price = new FormGroup({
    min: new FormControl<number | null>(null, [Validators.min(0)]),
    max: new FormControl<number | null>(null, [Validators.min(0)]),
  });

  constructor() {
    // Keep the boxes in step with the URL (Back button, "Clear all", a shared link)
    effect(() => this.price.setValue({ min: this.minPrice() ?? null, max: this.maxPrice() ?? null }));
  }

  readonly priceActive = computed(() => this.minPrice() != null || this.maxPrice() != null);
  readonly anyActive = computed(() => !!this.brand() || this.priceActive() || this.inStock());

  get priceRangeWrong(): boolean {
    const { min, max } = this.price.value;
    return min != null && max != null && min > max;
  }

  applyPrice(): void {
    if (this.price.invalid || this.priceRangeWrong) {
      this.price.markAllAsTouched();
      return;
    }
    const { min, max } = this.price.value;
    this.changed.emit({ minPrice: min ?? null, maxPrice: max ?? null });
  }

  chooseSort(value: ProductSort): void {
    this.changed.emit({ sort: value === 'NEWEST' ? null : value });   // the default keeps the URL clean
  }

  clearAll(): void {
    this.changed.emit({ brand: null, minPrice: null, maxPrice: null, inStock: null });
  }
}
