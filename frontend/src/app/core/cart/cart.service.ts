import { computed, effect, Injectable, signal } from '@angular/core';
import { ProductDetail, ProductSummary, ProductType } from '../models/product';

/** One product in the cart. The price is the last one we saw, for showing totals; checkout uses the server's. */
export interface CartItem {
  productId: number;
  name: string;
  brand: string;
  productType: ProductType;
  imageUrl: string | null;
  price: number;
  quantity: number;
}

/** What the cart needs to know about a product to add it. */
export type CartProduct = Omit<CartItem, 'quantity'>;

export function toCartProduct(p: ProductSummary | ProductDetail): CartProduct {
  return { productId: p.id, name: p.name, brand: p.brand, productType: p.productType, imageUrl: p.imageUrl, price: p.price };
}

// The backend's limits for one order (PlaceOrderRequest), so the cart never holds an order it would refuse
export const MAX_PER_PRODUCT = 10;
export const MAX_PRODUCTS = 50;

const STORAGE_KEY = 'futuretech.cart';

export type AddResult = 'added' | 'capped' | 'full';

/**
 * The shopping cart (decided: it lives in the browser only, the backend has no cart).
 * Saved in this browser's localStorage so it survives a reload; prices in it are only for display.
 */
@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly lines = signal<CartItem[]>(load());

  readonly items = this.lines.asReadonly();
  /** For the badge on the cart icon: number of pieces, not of different products. */
  readonly count = computed(() => this.lines().reduce((sum, i) => sum + i.quantity, 0));
  readonly total = computed(() => round2(this.lines().reduce((sum, i) => sum + i.price * i.quantity, 0)));

  constructor() {
    effect(() => save(this.lines()));
  }

  /**
   * Adds to what is already there. 'capped' = some were added but this product hit its maximum of 10;
   * 'full' = nothing added (already 10 of it, or 50 different products in the cart).
   */
  add(product: CartProduct, quantity = 1): AddResult {
    const existing = this.lines().find((i) => i.productId === product.productId);
    if (!existing && this.lines().length >= MAX_PRODUCTS) {
      return 'full';
    }
    const before = existing?.quantity ?? 0;
    const after = Math.min(MAX_PER_PRODUCT, before + quantity);
    if (after === before) {
      return 'full';
    }
    if (existing) {
      this.setQuantity(product.productId, after);
    } else {
      this.lines.update((all) => [...all, { ...product, quantity: after }]);
    }
    return after - before < quantity ? 'capped' : 'added';
  }

  setQuantity(productId: number, quantity: number): void {
    const clamped = Math.max(1, Math.min(MAX_PER_PRODUCT, Math.floor(quantity)));
    this.lines.update((all) => all.map((i) => i.productId === productId ? { ...i, quantity: clamped } : i));
  }

  remove(productId: number): void {
    this.lines.update((all) => all.filter((i) => i.productId !== productId));
  }

  /** Brings a line up to date with the catalog (a new price or name) without changing its quantity. */
  refresh(product: CartProduct): void {
    this.lines.update((all) => all.map((i) => i.productId === product.productId ? { ...product, quantity: i.quantity } : i));
  }

  clear(): void {
    this.lines.set([]);
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// Storage can be missing or blocked (private windows, tests): the cart then simply isn't saved.
function load(): CartItem[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    // Saved by an older version or edited by hand? Keep only lines that look right.
    return Array.isArray(parsed) ? parsed.filter(isCartItem).slice(0, MAX_PRODUCTS) : [];
  } catch {
    return [];
  }
}

function save(items: CartItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // not saved; the cart still works until the page is closed
  }
}

function isCartItem(value: unknown): value is CartItem {
  const i = value as CartItem;
  return typeof i === 'object' && i !== null && Number.isInteger(i.productId) && typeof i.name === 'string'
    && typeof i.price === 'number' && Number.isInteger(i.quantity) && i.quantity >= 1 && i.quantity <= MAX_PER_PRODUCT;
}
