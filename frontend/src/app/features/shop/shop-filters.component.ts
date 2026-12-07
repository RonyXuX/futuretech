import { Component, computed, effect, inject, input, output } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { catchError, of, switchMap } from 'rxjs';
import { ProductService } from '../../core/api/product.service';
import { ProductSort } from '../../core/models/product';

/** URL changes the filter bar asks for; null removes that parameter from the URL. */
export type FilterChange =
  Partial<Record<'brand' | 'minPrice' | 'maxPrice' | 'inStock' | 'sort', string | number | boolean | null>>;

export const SORT_OPTIONS: { value: ProductSort; label: string }[] = [
  { value: 'NEWEST', label: 'Newest' },
  { value: 'PRICE_ASC', label: 'Price: low to high' },
  { value: 'PRICE_DESC', label: 'Price: high to low' },
  { value: 'NAME', label: 'Name (A–Z)' },
  { value: 'PERFORMANCE', label: 'Performance' },
];

/**
 * The row of pill-shaped filters above the products. It never filters anything itself: it tells the
 * shop page which URL parameters to change, and the shop page (which reads the URL) loads the products.
 */
@Component({
  selector: 'app-shop-filters',
  imports: [ReactiveFormsModule, MatMenuModule, MatIconModule],
  templateUrl: './shop-filters.component.html',
  styleUrl: './shop-filters.component.scss',
})
export class ShopFiltersComponent {
  private readonly productService = inject(ProductService);

  readonly category = input<string>();
  readonly brand = input<string>();
  readonly minPrice = input<number>();
  readonly maxPrice = input<number>();
  readonly inStock = input(false);
  readonly sort = input<ProductSort>();

  readonly changed = output<FilterChange>();

  readonly sortOptions = SORT_OPTIONS;
  readonly sortLabel = computed(() => SORT_OPTIONS.find((o) => o.value === (this.sort() ?? 'NEWEST'))!.label);

  // Only the brands of the open category (a CPU tab lists AMD and Intel, not Logitech)
  readonly brands = toSignal(
    toObservable(this.category).pipe(
      switchMap((category) => this.productService.getBrands(category).pipe(catchError(() => of([])))),
    ),
    { initialValue: [] as string[] },
  );

  readonly price = new FormGroup({
    min: new FormControl<number | null>(null, [Validators.min(0)]),
    max: new FormControl<number | null>(null, [Validators.min(0)]),
  });

  constructor() {
    // Keep the boxes in step with the URL (Back button, "Clear filters", a shared link)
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
