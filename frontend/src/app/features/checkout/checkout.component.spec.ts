import { memoryStorage } from '../../testing/memory-storage';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { CartService } from '../../core/cart/cart.service';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { User } from '../../core/models/auth';
import { cardNumber, notExpired, passesLuhn } from './card-checks';
import { CheckoutComponent } from './checkout.component';
import { FormControl } from '@angular/forms';

const USER: User = { id: 4, email: 'sara@example.com', firstName: 'Sara', lastName: 'Mansour', phone: '+961 70 123 456',
  role: 'CUSTOMER', pointsBalance: 120 };

// A well-known test number that passes Luhn
const TEST_CARD = { number: '4242 4242 4242 4242', name: 'Test Customer', expiry: '12/30', cvc: '123' };

describe('CheckoutComponent (/checkout)', () => {
  let fixture: ComponentFixture<CheckoutComponent>;
  let component: CheckoutComponent;
  let backend: HttpTestingController;
  let cart: CartService;
  let reloadUser: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    reloadUser = vi.fn();
    TestBed.configureTestingModule({
      imports: [CheckoutComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user: signal(USER), reloadUser } },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    cart = TestBed.inject(CartService);
    cart.add({ productId: 3, name: 'Ryzen 7', brand: 'AMD', productType: 'CPU', imageUrl: null, price: 451.99 }, 1);
    cart.add({ productId: 9, name: 'Corsair 32GB', brand: 'Corsair', productType: 'RAM', imageUrl: null, price: 100 }, 2);
    fixture = TestBed.createComponent(CheckoutComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function fillAddress(): void {
    component.shipping.patchValue({ address: '  12 Hamra Street ', city: 'Beirut' });
  }

  function fillCard(): void {
    component.card.setValue(TEST_CARD);
  }

  it('fills in the name and phone from the account, and shows the total and points', () => {
    expect(component.shipping.getRawValue()).toEqual({ fullName: 'Sara Mansour', address: '', city: '', phone: '+961 70 123 456' });
    expect(page().querySelector('.summary')?.textContent).toContain('$651.99');
    expect(page().querySelector('.points')?.textContent).toContain('651 points');
  });

  it('sends nothing until both forms are valid', () => {
    component.placeOrder();

    backend.expectNone('/api/orders');
    expect(component.shipping.controls.address.touched).toBe(true);
    expect(component.card.controls.number.touched).toBe(true);
  });

  it('a test card number passes the checks', () => {
    fillCard();

    expect(component.card.valid).toBe(true);
  });

  it('sends the items, the trimmed address and the card to check (no prices, no name on card), then empties the cart and opens the order', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fillAddress();
    fillCard();

    component.placeOrder();
    const request = backend.expectOne('/api/orders');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      items: [{ productId: 3, quantity: 1 }, { productId: 9, quantity: 2 }],
      shipping: { fullName: 'Sara Mansour', address: '12 Hamra Street', city: 'Beirut', phone: '+961 70 123 456' },
      payment: { cardNumber: '4242 4242 4242 4242', expiry: '12/30', cvc: '123' },
    });
    expect(JSON.stringify(request.request.body)).not.toContain(TEST_CARD.name);
    request.flush({ id: 41 });

    expect(cart.items()).toEqual([]);
    expect(reloadUser).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/orders', 41], { queryParams: { placed: true }, replaceUrl: true });
  });

  function usable(available: number, maxUsable: number): void {
    backend.expectOne((r) => r.url === '/api/me/points/usable').flush({ available, maxUsable,
      maxDiscount: maxUsable / 100, minimumToUse: 500, maxPercent: 20, pointsPerDollar: 100 });
    fixture.detectChanges();
  }

  it('asks the server what this order may use, for the cart total', () => {
    const request = backend.expectOne((r) => r.url === '/api/me/points/usable');
    expect(request.request.params.get('subtotal')).toBe('651.99');
  });

  it('points: ticking the box takes them off the total, earns points only on the rest, and sends pointsToUse', () => {
    usable(1850, 1850);
    expect(page().querySelector('.use-points')?.textContent).toContain('Use 1850 points ($18.50 off)');

    component.usePoints.set(true);
    fixture.detectChanges();
    expect(page().querySelector('.discount')?.textContent).toContain('$18.50');
    expect(page().querySelector('.row.total')?.textContent).toContain('$633.49');
    expect(page().querySelector('.points')?.textContent).toContain('633 points');

    fillAddress();
    fillCard();
    component.placeOrder();
    expect(backend.expectOne('/api/orders').request.body.pointsToUse).toBe(1850);
  });

  it('points: under the minimum, explains it and offers no box', () => {
    usable(320, 0);

    expect(page().querySelector('mat-checkbox')).toBeNull();
    expect(page().querySelector('.use-points')?.textContent).toContain('from 500');
  });

  it('400 on pointsToUse: says why, unticks the box and asks again', () => {
    usable(1850, 1850);
    component.usePoints.set(true);
    fillAddress();
    fillCard();

    component.placeOrder();
    backend.expectOne('/api/orders').flush(
      { status: 400, detail: 'Some fields are invalid.', errors: { pointsToUse: 'you have 900 points you can use now' } },
      { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();

    expect(page().querySelector('.form-error')?.textContent).toContain('you have 900 points you can use now');
    expect(component.usePoints()).toBe(false);
    usable(900, 900);   // asked again
  });

  it('409: keeps the cart and lists what can\'t be ordered', () => {
    fillAddress();
    fillCard();

    component.placeOrder();
    backend.expectOne('/api/orders').flush(
      { status: 409, detail: "Some items in your cart can't be ordered.", problems: ['Ryzen 7: only 0 left'] },
      { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(cart.items()).toHaveLength(2);
    const alert = page().querySelector('.form-error')!;
    expect(alert.textContent).toContain("Some items in your cart can't be ordered.");
    expect(alert.textContent).toContain('Ryzen 7: only 0 left');
    expect(component.busy()).toBe(false);
  });

  it('400: shows the server\'s message next to the field', () => {
    fillAddress();
    fillCard();

    component.placeOrder();
    backend.expectOne('/api/orders').flush(
      { status: 400, detail: 'Invalid request', errors: { 'shipping.city': 'City is too long' } },
      { status: 400, statusText: 'Bad Request' });

    expect(component.shipping.controls.city.getError('server')).toBe('City is too long');
    expect(component.error()).toBeNull();
  });

  it('400 on the card: shows the server\'s message under the card field', () => {
    fillAddress();
    fillCard();

    component.placeOrder();
    backend.expectOne('/api/orders').flush(
      { status: 400, detail: 'Some fields are invalid.', errors: { 'payment.cardNumber': 'is not a valid card number' } },
      { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();

    expect(component.card.controls.number.getError('server')).toBe('is not a valid card number');
    expect(page().querySelector('mat-error')?.textContent).toContain('is not a valid card number');
  });

  it('a number that fails Luhn is caught before anything is sent', () => {
    fillAddress();
    fillCard();
    component.card.controls.number.setValue('4242 4242 4242 4241');

    component.placeOrder();
    fixture.detectChanges();

    backend.expectNone('/api/orders');
    expect(page().querySelector('mat-error')?.textContent).toContain("This card number isn't valid");
  });
});

describe('cardNumber (Luhn)', () => {
  const check = (value: string) => cardNumber(new FormControl(value));

  it('accepts well-known test numbers, with or without spaces or dashes', () => {
    for (const n of ['4242424242424242', '4242 4242 4242 4242', '4111-1111-1111-1111', '4222222222222',
      '5555555555554444', '378282246310005']) {
      expect(check(n), n).toBeNull();
    }
  });

  it('refuses a wrong checksum, the wrong length or letters', () => {
    expect(check('4242424242424241')).toEqual({ luhn: true });   // last digit mistyped
    expect(check('4242424242424224')).toEqual({ luhn: true });   // two neighbours swapped
    expect(check('424242424242')).toEqual({ format: true });     // 12 digits
    expect(check('42424242424242424242')).toEqual({ format: true });
    expect(check('4242 4242 4242 424a')).toEqual({ format: true });
    expect(check('')).toBeNull();   // "required" reports the empty field
  });

  it('passesLuhn: the classic worked example', () => {
    expect(passesLuhn('79927398713')).toBe(true);
    expect(passesLuhn('79927398710')).toBe(false);
  });
});

describe('notExpired (card expiry MM/YY)', () => {
  const check = (value: string) => notExpired(new FormControl(value));
  const now = new Date();
  const thisMonth = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getFullYear() % 100).padStart(2, '0')}`;

  it('accepts this month and later, refuses the past and bad formats', () => {
    expect(check(thisMonth)).toBeNull();
    expect(check('12/99')).toBeNull();
    expect(check('01/20')).toEqual({ expired: true });
    expect(check('13/30')).toEqual({ format: true });
    expect(check('1230')).toEqual({ format: true });
    expect(check('')).toBeNull();   // "required" reports the empty field
  });
});
