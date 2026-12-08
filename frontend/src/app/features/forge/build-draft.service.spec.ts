import { TestBed } from '@angular/core/testing';
import { CartProduct } from '../../core/cart/cart.service';
import { ProductType } from '../../core/models/product';
import { fakeAuth, FakeAuth, provideFakeAuth } from '../../testing/fake-auth';
import { memoryStorage } from '../../testing/memory-storage';
import { BuildDraftService, MAX_QUANTITY } from './build-draft.service';

const KEY = 'futuretech.build';

function part(id: number, productType: ProductType, price = 100): CartProduct {
  return { productId: id, name: `Part ${id}`, brand: 'Brand', productType, imageUrl: null, price };
}

describe('BuildDraftService (the build in the builder)', () => {
  let draft: BuildDraftService;
  let auth: FakeAuth;

  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    auth = fakeAuth(7);
    TestBed.configureTestingModule({ providers: [provideFakeAuth(auth)] });
    draft = TestBed.inject(BuildDraftService);
  });

  it('a one-part slot (CPU) swaps the old part for the new one', () => {
    expect(draft.choose(part(1, 'CPU'))).toBe('added');
    expect(draft.choose(part(2, 'CPU'))).toBe('replaced');

    expect(draft.items()).toEqual([{ productId: 2, quantity: 1 }]);
  });

  it('RAM and storage take several products, and more of the same one up to the limit', () => {
    draft.choose(part(10, 'RAM'));
    draft.choose(part(11, 'RAM'));
    expect(draft.choose(part(10, 'RAM'))).toBe('more');

    expect(draft.items()).toEqual([{ productId: 10, quantity: 2 }, { productId: 11, quantity: 1 }]);

    draft.setQuantity(10, 50);
    expect(draft.items()[0].quantity).toBe(MAX_QUANTITY);
    expect(draft.choose(part(10, 'RAM'))).toBe('full');
  });

  it('only RAM and storage have a quantity', () => {
    draft.choose(part(1, 'CPU'));
    draft.setQuantity(1, 3);
    expect(draft.items()[0].quantity).toBe(1);
  });

  it('refuses things that are not PC parts (a laptop)', () => {
    expect(draft.choose(part(5, 'LAPTOP'))).toBe('not-a-part');
    expect(draft.isEmpty()).toBe(true);
  });

  it('swap (a suggestion) puts the new part where the old one was, with the given quantity', () => {
    draft.choose(part(1, 'CPU'));
    draft.choose(part(10, 'RAM'));
    draft.choose(part(2, 'GPU'));

    draft.swap(10, part(11, 'RAM'), 2);

    expect(draft.items()).toEqual([{ productId: 1, quantity: 1 }, { productId: 11, quantity: 2 }, { productId: 2, quantity: 1 }]);
  });

  it('remove, replaceAll (keeps PC parts only) and clear', () => {
    draft.choose(part(1, 'CPU'));
    draft.choose(part(2, 'GPU'));
    draft.remove(1);
    expect(draft.items()).toEqual([{ productId: 2, quantity: 1 }]);

    draft.replaceAll([{ ...part(3, 'CASE'), quantity: 1 }, { ...part(4, 'ACCESSORY'), quantity: 1 }]);
    expect(draft.items()).toEqual([{ productId: 3, quantity: 1 }]);

    draft.clear();
    expect(draft.isEmpty()).toBe(true);
  });

  it('knows which saved build is open, and whether the parts changed since it was saved', () => {
    expect(draft.hasUnsavedChanges()).toBe(false);   // empty: nothing to lose
    draft.choose(part(1, 'CPU'));
    expect(draft.hasUnsavedChanges()).toBe(true);    // a new build, never saved

    draft.markSaved({ id: 5, name: 'Gaming rig', useCase: 'GAMING', visibility: 'PRIVATE' });
    expect(draft.opened()).toEqual({ id: 5, ownerId: 7, name: 'Gaming rig', useCase: 'GAMING', visibility: 'PRIVATE',
      items: [{ productId: 1, quantity: 1 }] });
    expect(draft.hasUnsavedChanges()).toBe(false);

    draft.choose(part(2, 'GPU'));
    expect(draft.hasUnsavedChanges()).toBe(true);
    draft.remove(2);
    expect(draft.hasUnsavedChanges()).toBe(false);   // back to what was saved
  });

  it('openSaved loads a saved build; forgetSaved and clear leave it', () => {
    draft.openSaved([{ ...part(1, 'CPU'), quantity: 1 }],
      { id: 9, name: 'Office', useCase: null, visibility: 'NAMED', items: [{ productId: 1, quantity: 1 }] });
    expect(draft.items()).toEqual([{ productId: 1, quantity: 1 }]);
    expect(draft.opened()?.id).toBe(9);

    draft.forgetSaved();
    expect(draft.opened()).toBeNull();
    expect(draft.items()).toHaveLength(1);   // the parts stay

    draft.markSaved({ id: 10, name: 'Copy', useCase: null, visibility: 'PRIVATE' });
    draft.clear();
    expect(draft.opened()).toBeNull();
  });

  it('the open saved build belongs to who saved it: another account (or a guest) starts a new build', () => {
    draft.choose(part(1, 'CPU'));
    draft.markSaved({ id: 5, name: 'Gaming rig', useCase: null, visibility: 'PRIVATE' });

    auth.user.set({ id: 8 });
    expect(draft.opened()).toBeNull();
    expect(draft.hasUnsavedChanges()).toBe(true);
    expect(draft.items()).toHaveLength(1);   // the parts stay

    auth.user.set(null);
    draft.markSaved({ id: 6, name: 'Guest build', useCase: null, visibility: 'PRIVATE' });
    expect(draft.opened()).toBeNull();

    auth.user.set({ id: 7 });
    expect(draft.opened()).toBeNull();       // the guest's markSaved forgot build 5
  });

  it('remembers the open saved build after a reload', () => {
    draft.choose(part(1, 'CPU'));
    draft.markSaved({ id: 5, name: 'Gaming rig', useCase: null, visibility: 'PRIVATE' });
    TestBed.tick();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideFakeAuth(auth)] });
    const again = TestBed.inject(BuildDraftService);
    expect(again.opened()?.name).toBe('Gaming rig');
    expect(again.hasUnsavedChanges()).toBe(false);
  });

  it('is kept in this browser, and broken saved lines are dropped', () => {
    draft.choose(part(1, 'CPU'));
    TestBed.tick();
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([{ ...part(1, 'CPU'), quantity: 1 }]);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideFakeAuth(auth)] });
    localStorage.setItem(KEY, JSON.stringify([
      { ...part(1, 'CPU'), quantity: 1 },
      { ...part(2, 'RAM'), quantity: 99 },     // above the limit
      { ...part(3, 'LAPTOP'), quantity: 1 },   // not a PC part
    ]));
    expect(TestBed.inject(BuildDraftService).items()).toEqual([{ productId: 1, quantity: 1 }]);
  });
});
