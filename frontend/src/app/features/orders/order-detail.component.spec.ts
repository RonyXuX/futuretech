import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { Order } from '../../core/models/order';
import { OrderDetailComponent } from './order-detail.component';

const ORDER: Order = {
  id: 41, status: 'PLACED', totalAmount: 651.99, subtotalAmount: 651.99, pointsUsed: 0, pointsDiscount: 0, pointsEarned: 651, createdAt: '2026-12-07T21:00:00',
  shipping: { fullName: 'Sara Mansour', address: '12 Hamra Street', city: 'Beirut', phone: '+961 70 123 456' },
  items: [
    { productId: 3, sku: 'FT-CPU-003', name: 'Ryzen 7', quantity: 1, unitPrice: 451.99, lineTotal: 451.99,
      warrantyExpiresOn: '2029-12-07' },
    { productId: 9, sku: 'FT-RAM-004', name: 'Corsair 32GB', quantity: 2, unitPrice: 100, lineTotal: 200,
      warrantyExpiresOn: null },
  ],
};

describe('OrderDetailComponent (/orders/:id)', () => {
  let fixture: ComponentFixture<OrderDetailComponent>;
  let backend: HttpTestingController;
  let reloadUser: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    reloadUser = vi.fn();
    TestBed.configureTestingModule({
      imports: [OrderDetailComponent],
      providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting(),
        { provide: AuthService, useValue: { user: signal(null), reloadUser } }],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OrderDetailComponent);
  });

  function open(id: string, placed?: string): void {
    fixture.componentRef.setInput('id', id);
    if (placed !== undefined) {
      fixture.componentRef.setInput('placed', placed);
    }
    fixture.detectChanges();
  }

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('right after checkout: thanks the customer and shows items, warranty, total, points and address', () => {
    open('41', 'true');
    backend.expectOne('/api/orders/41').flush(ORDER);
    fixture.detectChanges();

    const text = page().textContent!;
    expect(page().querySelector('.thanks')?.textContent).toContain('You earned 651 points');
    expect(page().querySelectorAll('.items li')).toHaveLength(2);
    expect(text).toContain('Warranty until Dec 7, 2029');
    expect(page().querySelectorAll('.warranty')).toHaveLength(1);
    expect(page().querySelector('.total')?.textContent).toContain('$651.99');
    expect(page().querySelector('.address')?.textContent).toContain('12 Hamra Street');
    expect(page().querySelector('.status')?.textContent).toContain('Placed');
  });

  it('opened later: just the order number, no thank-you', () => {
    open('41');
    backend.expectOne('/api/orders/41').flush(ORDER);
    fixture.detectChanges();

    expect(page().querySelector('.thanks')).toBeNull();
    expect(page().querySelector('h1')?.textContent).toContain('Order #41');
  });

  it('paid partly with points: shows the subtotal, the points discount and what was paid', () => {
    open('41');
    backend.expectOne('/api/orders/41').flush({ ...ORDER, subtotalAmount: 651.99, pointsUsed: 1850, pointsDiscount: 18.5,
      totalAmount: 633.49 });
    fixture.detectChanges();

    expect(page().querySelector('.discount')?.textContent).toContain('1850 points');
    expect(page().querySelector('.discount')?.textContent).toContain('$18.50');
    expect(page().querySelector('.total')?.textContent).toContain('$633.49');
  });

  it('without points: no subtotal or discount lines', () => {
    open('41');
    backend.expectOne('/api/orders/41').flush(ORDER);
    fixture.detectChanges();

    expect(page().querySelector('.discount')).toBeNull();
  });

  it('someone else\'s order or a missing one: "not found"', () => {
    open('99');
    backend.expectOne('/api/orders/99').flush({ status: 404 }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(page().querySelector('h1')?.textContent).toContain('Order not found');
  });

  /** Answers the confirm pop-up with yes or no. */
  function answerConfirm(yes: boolean): void {
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(yes) } as never);
  }

  function cancelButton(): HTMLButtonElement | null {
    return page().querySelector<HTMLButtonElement>('button.cancel');
  }

  it('a placed order can be cancelled after confirming: shows it cancelled and refreshes the points', () => {
    open('41');
    backend.expectOne('/api/orders/41').flush(ORDER);
    fixture.detectChanges();
    answerConfirm(true);

    cancelButton()!.click();
    const call = backend.expectOne('/api/orders/41/cancel');
    expect(call.request.method).toBe('POST');
    call.flush({ ...ORDER, status: 'CANCELLED', items: ORDER.items.map((i) => ({ ...i, warrantyExpiresOn: null })) });
    fixture.detectChanges();

    expect(page().querySelector('.status')?.textContent).toContain('Cancelled');
    expect(page().querySelectorAll('.warranty')).toHaveLength(0);
    expect(cancelButton()).toBeNull();
    expect(reloadUser).toHaveBeenCalled();
  });

  it('saying no in the confirm pop-up sends nothing', () => {
    open('41');
    backend.expectOne('/api/orders/41').flush(ORDER);
    fixture.detectChanges();
    answerConfirm(false);

    cancelButton()!.click();

    backend.expectNone('/api/orders/41/cancel');
  });

  it('shipped already (409): says why, in place', () => {
    open('41');
    backend.expectOne('/api/orders/41').flush(ORDER);
    fixture.detectChanges();
    answerConfirm(true);

    cancelButton()!.click();
    backend.expectOne('/api/orders/41/cancel').flush(
      { status: 409, detail: 'Only orders that have not shipped yet can be cancelled' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(page().querySelector('.error')?.textContent).toContain('Only orders that have not shipped yet can be cancelled');
  });

  it('no cancel button once the order has shipped', () => {
    open('41');
    backend.expectOne('/api/orders/41').flush({ ...ORDER, status: 'SHIPPED' });
    fixture.detectChanges();

    expect(cancelButton()).toBeNull();
  });
});
