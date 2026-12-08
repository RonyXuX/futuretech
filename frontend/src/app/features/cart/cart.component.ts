import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ProductService } from '../../core/api/product.service';
import { CartItem, CartService, MAX_PER_PRODUCT, toCartProduct } from '../../core/cart/cart.service';
import { isApiError } from '../../core/errors/api-error';
import { productIcon } from '../shop/product-icon';
import { EmptyStateComponent } from '../../shared/empty-state.component';

/** What the check against the catalog found for one line. */
export type LineCheck =
  | { kind: 'ok' }
  | { kind: 'price-changed'; was: number }
  | { kind: 'short'; stock: number }    // fewer in stock than in the cart (0 = sold out)
  | { kind: 'gone' };                   // no longer sold

/** /cart: what's in the cart, checked against today's prices and stock. */
@Component({
  selector: 'app-cart',
  imports: [EmptyStateComponent, CurrencyPipe, RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './cart.component.html',
  styleUrl: './cart.component.scss',
})
export class CartComponent {
  private readonly productService = inject(ProductService);
  readonly cart = inject(CartService);
  /** The store's admin account can't place orders (backend: POST /api/orders is for customers only). */
  readonly isStoreTeam = inject(AuthService).isStoreTeam;
  readonly productIcon = productIcon;
  readonly maxPerProduct = MAX_PER_PRODUCT;

  readonly checking = signal(true);
  readonly checks = signal<Record<number, LineCheck>>({});
  /** Today's stock per product, so "+" stops there. */
  private readonly stock = signal<Record<number, number>>({});

  /** Points rule (backend PointsService): 1 point per whole dollar of the order. */
  readonly points = computed(() => Math.floor(this.cart.total()));

  /** Checkout waits until every line can really be ordered. */
  readonly blocked = computed(() => this.cart.items().some((i) => {
    const check = this.checks()[i.productId];
    return check?.kind === 'gone' || (check?.kind === 'short' && i.quantity > check.stock);
  }));

  constructor() {
    this.checkAgainstCatalog();
  }

  /**
   * One request per product (a cart holds at most 50). Updates prices and names in the cart and
   * remembers what changed, so the page can say so.
   */
  private checkAgainstCatalog(): void {
    const items = this.cart.items();
    if (items.length === 0) {
      this.checking.set(false);
      return;
    }
    forkJoin(items.map((item) => this.productService.getProduct(item.productId).pipe(
      map((product): [number, LineCheck] => {
        const was = item.price;
        this.cart.refresh(toCartProduct(product));
        this.stock.update((all) => ({ ...all, [item.productId]: product.stockQuantity }));
        if (product.stockQuantity < item.quantity) {
          return [item.productId, { kind: 'short', stock: product.stockQuantity }];
        }
        return [item.productId, product.price !== was ? { kind: 'price-changed', was } : { kind: 'ok' }];
      }),
      catchError((error: unknown) => of<[number, LineCheck]>(
        // 404 = hidden or deleted; any other failure: don't block the customer over our hiccup
        [item.productId, isApiError(error) && error.status === 404 ? { kind: 'gone' } : { kind: 'ok' }])),
    ))).subscribe((results) => {
      this.checks.set(Object.fromEntries(results));
      this.checking.set(false);
    });
  }

  check(item: CartItem): LineCheck {
    return this.checks()[item.productId] ?? { kind: 'ok' };
  }

  /** The most this line can be set to: the stock if we know it's lower than the order limit. */
  maxFor(item: CartItem): number {
    const stock = this.stock()[item.productId] ?? MAX_PER_PRODUCT;
    return Math.max(1, Math.min(MAX_PER_PRODUCT, stock));
  }

  change(item: CartItem, by: number): void {
    this.cart.setQuantity(item.productId, Math.min(this.maxFor(item), item.quantity + by));
  }
}
