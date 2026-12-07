import { computed, effect, Injectable, signal } from '@angular/core';
import { CartProduct } from '../../core/cart/cart.service';
import { BuildItem } from '../../core/models/forge';
import { slotOf } from './part-slots';

/** One chosen part. The price is for showing; the live check's total uses the server's prices. */
export interface BuildPart extends CartProduct {
  quantity: number;
}

// The backend's limits for a build (BuildCheckRequest)
export const MAX_QUANTITY = 8;
export const MAX_PARTS = 30;

const STORAGE_KEY = 'futuretech.build';

export type ChooseResult = 'added' | 'replaced' | 'more' | 'full' | 'not-a-part';

/**
 * The build being made in the builder. Kept in this browser (like the cart) so a reload or a visit to a
 * product page doesn't lose it.
 */
@Injectable({ providedIn: 'root' })
export class BuildDraftService {
  private readonly list = signal<BuildPart[]>(load());

  readonly parts = this.list.asReadonly();
  /** What the API wants: ids and quantities only. */
  readonly items = computed<BuildItem[]>(() => this.list().map((p) => ({ productId: p.productId, quantity: p.quantity })));
  readonly isEmpty = computed(() => this.list().length === 0);

  constructor() {
    effect(() => save(this.list()));
  }

  /**
   * A one-part slot (CPU, board...) swaps the old part out; RAM and storage add another product,
   * or one more of a product already there.
   */
  choose(product: CartProduct): ChooseResult {
    const slot = slotOf(product.productType);
    if (!slot) {
      return 'not-a-part';
    }
    const existing = this.list().find((p) => p.productId === product.productId);
    if (slot.multiple) {
      if (existing) {
        if (existing.quantity >= MAX_QUANTITY) {
          return 'full';
        }
        this.setQuantity(product.productId, existing.quantity + 1);
        return 'more';
      }
      if (this.list().length >= MAX_PARTS) {
        return 'full';
      }
      this.list.update((all) => [...all, { ...product, quantity: 1 }]);
      return 'added';
    }
    const replaced = this.list().some((p) => p.productType === product.productType);
    this.list.update((all) => [...all.filter((p) => p.productType !== product.productType), { ...product, quantity: 1 }]);
    return replaced ? 'replaced' : 'added';
  }

  /** Only RAM and storage have a quantity; it stays between 1 and 8. */
  setQuantity(productId: number, quantity: number): void {
    const clamped = Math.max(1, Math.min(MAX_QUANTITY, Math.floor(quantity)));
    this.list.update((all) => all.map((p) => p.productId === productId && slotOf(p.productType)?.multiple
      ? { ...p, quantity: clamped } : p));
  }

  /** Applies a suggestion: the old part goes out, the new one takes its place (same position, given quantity). */
  swap(oldProductId: number, replacement: CartProduct, quantity: number): void {
    const clamped = Math.max(1, Math.min(MAX_QUANTITY, quantity));
    this.list.update((all) => {
      const without = all.filter((p) => p.productId !== replacement.productId);
      const index = without.findIndex((p) => p.productId === oldProductId);
      const part = { ...replacement, quantity: clamped };
      return index < 0 ? [...without, part] : without.map((p, i) => i === index ? part : p);
    });
  }

  remove(productId: number): void {
    this.list.update((all) => all.filter((p) => p.productId !== productId));
  }

  /** Opening a shared model (or, later, a saved build) replaces the whole draft. */
  replaceAll(parts: BuildPart[]): void {
    this.list.set(parts.filter((p) => slotOf(p.productType)).slice(0, MAX_PARTS));
  }

  clear(): void {
    this.list.set([]);
  }
}

function load(): BuildPart[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isBuildPart).slice(0, MAX_PARTS) : [];
  } catch {
    return [];
  }
}

function save(parts: BuildPart[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(parts));
  } catch {
    // not saved; the draft still works until the page is closed
  }
}

function isBuildPart(value: unknown): value is BuildPart {
  const p = value as BuildPart;
  return typeof p === 'object' && p !== null && Number.isInteger(p.productId) && typeof p.name === 'string'
    && typeof p.price === 'number' && !!slotOf(p.productType)
    && Number.isInteger(p.quantity) && p.quantity >= 1 && p.quantity <= MAX_QUANTITY;
}
