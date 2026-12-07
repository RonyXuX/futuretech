import { memoryStorage } from '../../testing/memory-storage';
import { EMPTY } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { AddToCartService } from './add-to-cart.service';
import { CartProduct, CartService, MAX_PER_PRODUCT, MAX_PRODUCTS } from './cart.service';

const KEY = 'futuretech.cart';

function product(id: number, price = 100): CartProduct {
  return { productId: id, name: `Part ${id}`, brand: 'Brand', productType: 'CPU', imageUrl: null, price };
}

describe('CartService', () => {
  let cart: CartService;

  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    cart = TestBed.inject(CartService);
  });

  it('adds products, adds to the quantity of one already there, and totals the cart', () => {
    expect(cart.add(product(1, 99.99))).toBe('added');
    expect(cart.add(product(2, 10), 3)).toBe('added');
    expect(cart.add(product(1, 99.99))).toBe('added');

    expect(cart.items().map((i) => [i.productId, i.quantity])).toEqual([[1, 2], [2, 3]]);
    expect(cart.count()).toBe(5);
    expect(cart.total()).toBe(229.98);
  });

  it(`never holds more than ${MAX_PER_PRODUCT} of one product`, () => {
    cart.add(product(1), 8);

    expect(cart.add(product(1), 5)).toBe('capped');
    expect(cart.items()[0].quantity).toBe(MAX_PER_PRODUCT);
    expect(cart.add(product(1))).toBe('full');
  });

  it(`never holds more than ${MAX_PRODUCTS} different products`, () => {
    for (let id = 1; id <= MAX_PRODUCTS; id++) {
      cart.add(product(id));
    }

    expect(cart.add(product(999))).toBe('full');
    expect(cart.items()).toHaveLength(MAX_PRODUCTS);
    expect(cart.add(product(1))).toBe('added');   // more of one already there is still fine
  });

  it('setQuantity keeps the quantity between 1 and the maximum', () => {
    cart.add(product(1));

    cart.setQuantity(1, 0);
    expect(cart.items()[0].quantity).toBe(1);
    cart.setQuantity(1, 50);
    expect(cart.items()[0].quantity).toBe(MAX_PER_PRODUCT);
  });

  it('refresh updates the price and name but keeps the quantity; remove and clear empty it', () => {
    cart.add(product(1, 100), 2);
    cart.add(product(2));

    cart.refresh({ ...product(1, 80), name: 'Renamed' });
    expect(cart.items()[0]).toMatchObject({ name: 'Renamed', price: 80, quantity: 2 });

    cart.remove(1);
    expect(cart.items().map((i) => i.productId)).toEqual([2]);
    cart.clear();
    expect(cart.count()).toBe(0);
  });

  it('is saved in this browser and comes back after a reload', () => {
    cart.add(product(1), 2);
    TestBed.tick();   // runs the effect that saves

    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([{ ...product(1), quantity: 2 }]);

    TestBed.resetTestingModule();
    expect(TestBed.inject(CartService).items()).toEqual([{ ...product(1), quantity: 2 }]);
  });

  it('ignores a saved cart that was edited by hand or is broken', () => {
    TestBed.resetTestingModule();
    localStorage.setItem(KEY, JSON.stringify([
      { ...product(1), quantity: 2 },
      { ...product(2), quantity: 999 },     // above the limit
      { productId: 'x', name: 'Bad' },       // not a cart line
    ]));
    expect(TestBed.inject(CartService).items().map((i) => i.productId)).toEqual([1]);

    TestBed.resetTestingModule();
    localStorage.setItem(KEY, '{not json');
    expect(TestBed.inject(CartService).items()).toEqual([]);
  });
});

describe('AddToCartService', () => {
  let adder: AddToCartService;
  let cart: CartService;
  let messages: string[];

  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    messages = [];
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const snackBar = TestBed.inject(MatSnackBar);
    vi.spyOn(snackBar, 'open').mockImplementation((message: string) => {
      messages.push(message);
      return { onAction: () => EMPTY } as never;
    });
    adder = TestBed.inject(AddToCartService);
    cart = TestBed.inject(CartService);
  });

  it('says what was added, or why not', () => {
    adder.add(product(1));
    adder.add(product(2), 3);
    adder.add(product(2), 9);
    adder.add(product(2));

    expect(messages).toEqual([
      'Part 1 added to your cart.',
      '3 × Part 2 added to your cart.',
      `You can order at most ${MAX_PER_PRODUCT} of one product, so your cart now has ${MAX_PER_PRODUCT}.`,
      `Your cart already has ${MAX_PER_PRODUCT} of this product, the most for one order.`,
    ]);
  });

  it('adds the parts of a build that are still sold', () => {
    const line = (id: number, available: boolean) => ({ productId: id, sku: `S${id}`, name: `Part ${id}`,
      productType: 'RAM' as const, quantity: 2, unitPrice: 50, lineTotal: 100, available });

    adder.addBuild([line(1, true), line(2, true)]);
    adder.addBuild([line(3, true), line(4, false)]);
    adder.addBuild([line(5, false)]);

    expect(cart.items().map((i) => [i.productId, i.quantity, i.price])).toEqual([[1, 2, 50], [2, 2, 50], [3, 2, 50]]);
    expect(messages).toEqual([
      'All 2 parts added to your cart.',
      '1 of 2 parts added to your cart (the others are unavailable or already at the limit).',
      'None of these parts could be added: they are unavailable or your cart is at its limit.',
    ]);
  });
});
