import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { BuildLine } from '../models/forge-model';
import { CartProduct, CartService, MAX_PER_PRODUCT, MAX_PRODUCTS } from './cart.service';

/**
 * "Add to cart" buttons everywhere use this: it adds, then says what happened in a short pop-up with a
 * "View cart" link. (CartService itself has no UI, so it stays easy to test.)
 */
@Injectable({ providedIn: 'root' })
export class AddToCartService {
  private readonly cart = inject(CartService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);

  add(product: CartProduct, quantity = 1): void {
    const alreadyThere = this.cart.items().some((i) => i.productId === product.productId);
    switch (this.cart.add(product, quantity)) {
      case 'added':
        this.tell(quantity === 1 ? `${product.name} added to your cart.` : `${quantity} × ${product.name} added to your cart.`);
        break;
      case 'capped':
        this.tell(`You can order at most ${MAX_PER_PRODUCT} of one product, so your cart now has ${MAX_PER_PRODUCT}.`);
        break;
      case 'full':
        this.tell(alreadyThere
          ? `Your cart already has ${MAX_PER_PRODUCT} of this product, the most for one order.`
          : `Your cart is full (${MAX_PRODUCTS} different products). Check out or remove something first.`);
        break;
    }
  }

  /** ForgeAI Models: every part of a shared build at once (parts no longer sold are skipped). */
  addBuild(lines: BuildLine[]): void {
    const available = lines.filter((l) => l.available).map((line) => ({
      product: { productId: line.productId, name: line.name, brand: '', productType: line.productType,
        imageUrl: null, price: line.unitPrice } satisfies CartProduct,
      quantity: line.quantity,
    }));
    this.addParts(available, lines.length);
  }

  /** Several parts at once (a build). total = how many parts the build has, sold or not. */
  addParts(parts: { product: CartProduct; quantity: number }[], total = parts.length): void {
    let added = 0;
    for (const { product, quantity } of parts) {
      if (this.cart.add(product, quantity) !== 'full') {
        added++;
      }
    }
    if (added === 0) {
      this.tell('None of these parts could be added: they are unavailable or your cart is at its limit.');
    } else if (added === total) {
      this.tell(`All ${added} parts added to your cart.`);
    } else {
      this.tell(`${added} of ${total} parts added to your cart (the others are unavailable or already at the limit).`);
    }
  }

  private tell(message: string): void {
    this.snackBar.open(message, 'View cart', { duration: 5000, panelClass: 'ft-snack-success' })
      .onAction().subscribe(() => void this.router.navigateByUrl('/cart'));
  }
}
