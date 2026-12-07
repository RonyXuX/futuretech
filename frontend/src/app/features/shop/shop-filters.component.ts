import { Component, effect, inject, input, output } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { catchError, of, switchMap } from 'rxjs';
import { ProductService } from '../../core/api/product.service';

/** URL changes the sidebar asks for; null removes a filter from the URL. */
export type FilterChange = Partial<Record<'brand' | 'minPrice' | 'maxPrice' | 'inStock', string | number | boolean | null>>;

/**
 * The shop's left sidebar. It never filters anything itself: it tells the shop page which URL
 * parameters to change, and the shop page (which reads the URL) loads the products.
 */
@Component({
  selector: 'app-shop-filters',
  imports: [ReactiveFormsModule, MatRadioModule, MatCheckboxModule, MatFormFieldModule, MatInputModule,
    MatButtonModule],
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

  readonly changed = output<FilterChange>();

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

  clearAll(): void {
    this.changed.emit({ brand: null, minPrice: null, maxPrice: null, inStock: null });
  }

  get anyActive(): boolean {
    return !!this.brand() || this.minPrice() != null || this.maxPrice() != null || this.inStock();
  }
}
