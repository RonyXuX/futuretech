import { memoryStorage } from '../../testing/memory-storage';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CartService } from '../../core/cart/cart.service';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { AuthService } from '../../core/auth/auth.service';
import { CartComponent } from './cart.component';

function line(id: number, price: number) {
  return { productId: id, name: `Part ${id}`, brand: 'Brand', productType: 'CPU' as const, imageUrl: null, price };
}

function detail(id: number, price: number, stockQuantity: number) {
  return { id, sku: `S${id}`, name: `Part ${id}`, brand: 'Brand', description: null, price, inStock: stockQuantity > 0,
    stockQuantity, productType: 'CPU', category: { id: 1, name: 'CPUs', slug: 'cpus', description: null },
    warrantyMonths: 24, performanceScore: 80, imageUrl: null, specs: null };
}

describe('CartComponent (/cart)', () => {
  let fixture: ComponentFixture<CartComponent>;
  let backend: HttpTestingController;
  let cart: CartService;

  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    TestBed.configureTestingModule({
      imports: [CartComponent],
      providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    cart = TestBed.inject(CartService);
  });

  function open(): void {
    fixture = TestBed.createComponent(CartComponent);
    fixture.detectChanges();
  }

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function checkoutLink(): HTMLAnchorElement {
    return page().querySelector<HTMLAnchorElement>('a.checkout')!;
  }

  it('empty cart: points to the shop and asks for nothing', () => {
    open();

    expect(page().textContent).toContain('Your cart is empty.');
    backend.expectNone(() => true);
  });

  it('shows the lines, total and points, and allows checkout when everything is fine', () => {
    cart.add(line(1, 100.5), 2);
    cart.add(line(2, 50));
    open();
    expect(checkoutLink().classList).toContain('mat-mdc-button-disabled');   // still checking

    backend.expectOne('/api/products/1').flush(detail(1, 100.5, 10));
    backend.expectOne('/api/products/2').flush(detail(2, 50, 3));
    fixture.detectChanges();

    expect(page().querySelectorAll('.line')).toHaveLength(2);
    expect(page().querySelector('.summary')?.textContent).toContain('$251.00');
    expect(page().querySelector('.points')?.textContent).toContain('251 points');
    expect(checkoutLink().classList).not.toContain('mat-mdc-button-disabled');
  });

  it('store accounts (admin, staff) can\x27t check out (the backend refuses their orders too)', () => {
    vi.spyOn(TestBed.inject(AuthService), 'isStoreTeam').mockReturnValue(true);
    cart.add(line(1, 100.5));
    open();
    backend.expectOne('/api/products/1').flush(detail(1, 100.5, 10));
    fixture.detectChanges();

    expect(page().querySelector('.summary')?.textContent).toContain("Store accounts (admin and staff) can't place orders");
    expect(checkoutLink().classList).toContain('mat-mdc-button-disabled');
  });

  it('updates a changed price and says so', () => {
    cart.add(line(1, 100));
    open();

    backend.expectOne('/api/products/1').flush(detail(1, 90, 10));
    fixture.detectChanges();

    expect(cart.total()).toBe(90);
    expect(page().querySelector('.note')?.textContent).toContain('Price changed from $100.00');
    expect(checkoutLink().classList).not.toContain('mat-mdc-button-disabled');
  });

  it('blocks checkout while a line is no longer sold or has too little stock, until it is fixed', () => {
    cart.add(line(1, 100), 5);
    cart.add(line(2, 100));
    open();

    backend.expectOne('/api/products/1').flush(detail(1, 100, 2));
    backend.expectOne('/api/products/2').flush({ title: 'Not Found', status: 404 }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    const text = page().textContent;
    expect(text).toContain('Only 2 left. Lower the quantity.');
    expect(text).toContain('No longer sold. Please remove it.');
    expect(checkoutLink().classList).toContain('mat-mdc-button-disabled');

    cart.setQuantity(1, 2);
    cart.remove(2);
    fixture.detectChanges();
    expect(checkoutLink().classList).not.toContain('mat-mdc-button-disabled');
  });

  it('+ stops at the stock, and remove takes the line out', () => {
    cart.add(line(1, 100), 2);
    open();
    backend.expectOne('/api/products/1').flush(detail(1, 100, 3));
    fixture.detectChanges();

    const more = page().querySelector<HTMLButtonElement>('[aria-label="One more"]')!;
    more.click();
    fixture.detectChanges();
    expect(cart.items()[0].quantity).toBe(3);
    expect(more.disabled).toBe(true);

    page().querySelector<HTMLButtonElement>('.remove')!.click();
    fixture.detectChanges();
    expect(page().textContent).toContain('Your cart is empty.');
  });
});
