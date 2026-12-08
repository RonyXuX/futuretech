import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { CartProduct } from '../../core/cart/cart.service';
import { BuildItem } from '../../core/models/forge';
import { ProductType } from '../../core/models/product';
import { BuildVisibility } from '../../core/models/saved-build';
import { slotOf } from './part-slots';

/** One chosen part. The price is for showing; the live check's total uses the server's prices. */
export interface BuildPart extends CartProduct {
  quantity: number;
}

/** A part line from the API (saved build, shared model, ForgeAI's build, a swap) as a builder part. */
export function toBuildPart(line: { productId: number; name: string; productType: ProductType; unitPrice: number;
  quantity: number }): BuildPart {
  return { productId: line.productId, name: line.name, brand: '', productType: line.productType, imageUrl: null,
    price: line.unitPrice, quantity: line.quantity };
}

// The backend's limits for a build (BuildCheckRequest)
export const MAX_QUANTITY = 8;
export const MAX_PARTS = 30;

const STORAGE_KEY = 'futuretech.build';
const OPENED_KEY = 'futuretech.build.saved';

/**
 * The saved build the draft came from, so "Save" can update it. items = its parts when last saved or opened.
 * ownerId: the draft stays in this browser across logins, but the build belongs to one account.
 */
export interface OpenedBuild {
  id: number;
  ownerId: number;
  name: string;
  useCase: string | null;
  visibility: BuildVisibility;
  items: BuildItem[];
}

export type ChooseResult = 'added' | 'replaced' | 'more' | 'full' | 'not-a-part';

/**
 * The build being made in the builder. Kept in this browser (like the cart) so a reload or a visit to a
 * product page doesn't lose it.
 */
@Injectable({ providedIn: 'root' })
export class BuildDraftService {
  private readonly list = signal<BuildPart[]>(load());
  private readonly auth = inject(AuthService);
  private readonly openedBuild = signal<OpenedBuild | null>(loadOpened());

  readonly parts = this.list.asReadonly();
  /** What the API wants: ids and quantities only. */
  readonly items = computed<BuildItem[]>(() => this.list().map((p) => ({ productId: p.productId, quantity: p.quantity })));
  readonly isEmpty = computed(() => this.list().length === 0);
  /** Only for its owner: after logging in as someone else, the parts stay but "Save" makes a new build. */
  readonly opened = computed(() => {
    const opened = this.openedBuild();
    return opened && opened.ownerId === this.auth.user()?.id ? opened : null;
  });
  /** Parts that would be lost by opening another build: a new build, or changes since the last save. */
  readonly hasUnsavedChanges = computed(() => {
    const opened = this.opened();
    return opened ? !sameItems(opened.items, this.items()) : !this.isEmpty();
  });

  constructor() {
    effect(() => save(STORAGE_KEY, this.list()));
    effect(() => save(OPENED_KEY, this.openedBuild()));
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

  /** Opening a shared model or a saved build, or applying all the optimizer's swaps, replaces the whole draft. */
  replaceAll(parts: BuildPart[]): void {
    this.list.set(parts.filter((p) => slotOf(p.productType)).slice(0, MAX_PARTS));
  }

  /** A saved build from "My builds": its parts that are still sold, and "Save" will update it. */
  openSaved(parts: BuildPart[], opened: Omit<OpenedBuild, 'ownerId'>): void {
    this.replaceAll(parts);
    this.remember(opened);
  }

  /** Just saved: the draft is now that build, with nothing unsaved. */
  markSaved(saved: Omit<OpenedBuild, 'items' | 'ownerId'>): void {
    this.remember({ ...saved, items: this.items() });
  }

  /** The parts stay, but "Save" makes a new build (a shared model was opened, or the saved build was deleted). */
  forgetSaved(): void {
    this.openedBuild.set(null);
  }

  clear(): void {
    this.list.set([]);
    this.openedBuild.set(null);
  }

  // only a logged-in customer can open or save a build
  private remember(build: Omit<OpenedBuild, 'ownerId'>): void {
    const ownerId = this.auth.user()?.id;
    this.openedBuild.set(ownerId === undefined ? null : { ...build, ownerId });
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

function loadOpened(): OpenedBuild | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(OPENED_KEY) ?? 'null') as OpenedBuild | null;
    return parsed && Number.isInteger(parsed.id) && Number.isInteger(parsed.ownerId) && typeof parsed.name === 'string'
      && Array.isArray(parsed.items)
      ? parsed : null;
  } catch {
    return null;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // not saved; the draft still works until the page is closed
  }
}

/** Order doesn't matter: the same products with the same quantities. */
function sameItems(a: BuildItem[], b: BuildItem[]): boolean {
  const key = (items: BuildItem[]) => items.map((i) => `${i.productId}x${i.quantity}`).sort().join(',');
  return key(a) === key(b);
}

function isBuildPart(value: unknown): value is BuildPart {
  const p = value as BuildPart;
  return typeof p === 'object' && p !== null && Number.isInteger(p.productId) && typeof p.name === 'string'
    && typeof p.price === 'number' && !!slotOf(p.productType)
    && Number.isInteger(p.quantity) && p.quantity >= 1 && p.quantity <= MAX_QUANTITY;
}
