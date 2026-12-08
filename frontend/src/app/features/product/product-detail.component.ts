import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, input, numberAttribute, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { catchError, map, of, startWith, switchMap, tap } from 'rxjs';
import { ProductService } from '../../core/api/product.service';
import { AddToCartService } from '../../core/cart/add-to-cart.service';
import { MAX_PER_PRODUCT, toCartProduct } from '../../core/cart/cart.service';
import { isApiError } from '../../core/errors/api-error';
import { ProductDetail, ProductType } from '../../core/models/product';
import { productIcon } from '../shop/product-icon';
import { specRows } from './spec-rows';
import { SkeletonComponent } from '../../shared/skeleton.component';

type ProductState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; product: ProductDetail };

/** The types the ForgeAI builder works with: a page for one of these offers "Use in ForgeAI builder". */
const PC_PARTS: ProductType[] = ['CPU', 'MOTHERBOARD', 'RAM', 'GPU', 'STORAGE', 'PSU', 'CASE', 'COOLER'];

/** /shop/product/:id */
@Component({
  selector: 'app-product-detail',
  imports: [SkeletonComponent, CurrencyPipe, RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './product-detail.component.html',
  styleUrl: './product-detail.component.scss',
})
export class ProductDetailComponent {
  private readonly productService = inject(ProductService);
  private readonly title = inject(Title);

  readonly id = input.required({ transform: (v: unknown) => numberAttribute(v, 0) });

  private readonly attempt = signal(0);
  private readonly request = computed(() => ({ id: this.id(), attempt: this.attempt() }));

  readonly state = toSignal(
    toObservable(this.request).pipe(
      switchMap(({ id }) => this.productService.getProduct(id).pipe(
        tap((product) => {
          this.title.setTitle(`${product.name} | FutureTech`);
          this.quantity.set(1);   // the page is reused when going from one product to another
        }),
        map((product): ProductState => ({ status: 'ready', product })),
        catchError((error: unknown) => {
          // the tab still showed the last product's name (the page is reused from one product to the next)
          this.title.setTitle('Product | FutureTech');
          // a hidden product is a 404 too, so customers can't tell it ever existed
          return of<ProductState>(isApiError(error) && (error.status === 404 || error.status === 400)
            ? { status: 'not-found' }
            : { status: 'error', message: isApiError(error) ? error.message : "Couldn't load this product." });
        }),
        startWith<ProductState>({ status: 'loading' }),
      )),
    ),
    { initialValue: { status: 'loading' } as ProductState },
  );

  readonly specs = computed(() => {
    const s = this.state();
    return s.status === 'ready' ? specRows(s.product.specs) : [];
  });

  readonly productIcon = productIcon;

  private readonly cart = inject(AddToCartService);
  /** How many to add: 1 up to the stock, and never more than one order allows (10). */
  readonly quantity = signal(1);

  maxQuantity(product: ProductDetail): number {
    return Math.min(MAX_PER_PRODUCT, product.stockQuantity);
  }

  changeQuantity(product: ProductDetail, by: number): void {
    this.quantity.set(Math.max(1, Math.min(this.maxQuantity(product), this.quantity() + by)));
  }

  addToCart(product: ProductDetail): void {
    this.cart.add(toCartProduct(product), this.quantity());
    this.quantity.set(1);
  }

  isPcPart(product: ProductDetail): boolean {
    return PC_PARTS.includes(product.productType);
  }

  warrantyText(months: number): string {
    if (months % 12 === 0) {
      const years = months / 12;
      return years === 1 ? '1 year' : `${years} years`;
    }
    return `${months} months`;
  }

  retry(): void {
    this.attempt.update((n) => n + 1);
  }
}
