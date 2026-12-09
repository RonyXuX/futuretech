import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { Role } from '../../core/models/auth';
import { actAs } from '../../testing/act-as';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { AdminCustomer, AdminCustomerSummary } from '../../core/models/admin';
import { PageResponse } from '../../core/models/page';
import { AdminCustomerDetailComponent } from './admin-customer-detail.component';
import { AdminCustomersComponent } from './admin-customers.component';

const LINA: AdminCustomerSummary = {
  id: 2, email: 'lina.haddad@example.com', firstName: 'Lina', lastName: 'Haddad', phone: null, pointsBalance: 120,
  createdAt: '2026-11-01T10:00:00',
};

const LINA_DETAIL: AdminCustomer = {
  ...LINA,
  orders: [{ id: 7, status: 'DELIVERED', totalAmount: 120.5, itemCount: 2, createdAt: '2026-11-02T10:00:00' }],
  pointsHistory: [
    { points: -5, reason: 'ADMIN_ADJUSTMENT', orderId: null, createdAt: '2026-11-05T10:00:00', availableAt: '2026-11-05T10:00:00' },
    { points: 125, reason: 'EARNED_PURCHASE', orderId: 7, createdAt: '2026-11-02T10:00:00', availableAt: '2026-11-02T10:00:00' },
  ],
};

function pageOf<T>(content: T[]): PageResponse<T> {
  return { content, page: 0, size: 20, totalElements: content.length, totalPages: 1 };
}

function setUp(role: Role = 'ADMIN') {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
  });
  actAs(TestBed.inject(AuthService), role);
  return TestBed.inject(HttpTestingController);
}

function el(fixture: ComponentFixture<unknown>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

describe('AdminCustomersComponent (/admin/customers)', () => {
  it('lists customers with their points, each opening its page', () => {
    const backend = setUp();
    const fixture = TestBed.createComponent(AdminCustomersComponent);
    fixture.detectChanges();

    backend.expectOne('/api/admin/customers?page=0&size=20').flush(pageOf([LINA]));
    fixture.detectChanges();

    const row = el(fixture).querySelector('a.row')!;
    expect(row.getAttribute('href')).toBe('/admin/customers/2');
    expect(row.textContent).toContain('Lina Haddad');
    expect(row.textContent).toContain('lina.haddad@example.com');
    expect(row.textContent).toContain('120 pts');
  });

  it('the search comes from the URL; typing puts it in the URL after a pause, back on page 1', () => {
    vi.useFakeTimers();
    try {
      const backend = setUp();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const fixture = TestBed.createComponent(AdminCustomersComponent);
      fixture.componentRef.setInput('search', 'lina');
      fixture.detectChanges();
      backend.expectOne('/api/admin/customers?page=0&size=20&search=lina').flush(pageOf([]));
      fixture.detectChanges();
      expect(el(fixture).textContent).toContain('No customer matches "lina"');
      expect(el(fixture).querySelector<HTMLInputElement>('input')!.value).toBe('lina');

      fixture.componentInstance.searchBox.setValue('  omar ');
      vi.advanceTimersByTime(300);

      expect(navigate).toHaveBeenCalledWith(['/admin/customers'],
        expect.objectContaining({ queryParams: { search: 'omar', page: null }, replaceUrl: true }));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('AdminCustomerDetailComponent (/admin/customers/:id)', () => {
  let fixture: ComponentFixture<AdminCustomerDetailComponent>;
  let backend: HttpTestingController;

  beforeEach(() => {
    backend = setUp();
    fixture = TestBed.createComponent(AdminCustomerDetailComponent);
    fixture.componentRef.setInput('id', '2');
    fixture.detectChanges();
    backend.expectOne('/api/admin/customers/2').flush(LINA_DETAIL);
    fixture.detectChanges();
  });

  function type(value: number): void {
    fixture.componentInstance.amount.setValue(value);
    fixture.detectChanges();
  }

  function save(): void {
    el(fixture).querySelector<HTMLButtonElement>('.adjust button')!.click();
    fixture.detectChanges();
  }

  it('shows contact, orders (to the admin order page) and the points history', () => {
    const text = el(fixture).textContent!;
    expect(text).toContain('Lina Haddad');
    expect(text).toContain('No phone number');
    expect(el(fixture).querySelector('a.order')?.getAttribute('href')).toBe('/admin/orders/7');
    expect(text).toContain('Earned from order #7');
    expect(text).toContain('Adjusted by the store');
    expect(el(fixture).querySelector('.balance')?.textContent).toContain('120');
  });

  it('adds points: shows the new balance first, sends the amount, then shows the updated customer', () => {
    type(50);
    expect(el(fixture).textContent).toContain('New balance: 170 points');

    save();
    const call = backend.expectOne('/api/admin/customers/2/points');
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toEqual({ amount: 50 });
    call.flush({ ...LINA_DETAIL, pointsBalance: 170,
      pointsHistory: [{ points: 50, reason: 'ADMIN_ADJUSTMENT', orderId: null, createdAt: '2026-12-08T10:00:00' },
        ...LINA_DETAIL.pointsHistory] });
    fixture.detectChanges();

    expect(el(fixture).querySelector('.balance')?.textContent).toContain('170');
    expect(el(fixture).querySelectorAll('.history li')).toHaveLength(3);
    expect(fixture.componentInstance.amount.value).toBeNull();
  });

  it('refuses 0, half points and going below 0 without asking the server', () => {
    for (const bad of [0, 1.5, -121]) {
      type(bad);
      save();
    }
    backend.expectNone('/api/admin/customers/2/points');
    expect(el(fixture).textContent).toContain('That would leave -1 points');
  });

  it('the balance changed meanwhile (409): the reason is shown', () => {
    type(-100);
    save();
    backend.expectOne('/api/admin/customers/2/points').flush(
      { status: 409, detail: 'The balance is 20 points, so -100 would go below 0.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(el(fixture).querySelector('[role=alert]')?.textContent).toContain('would go below 0');
  });
});

describe('AdminCustomerDetailComponent as STAFF', () => {
  it('shows the points but no form to change them', () => {
    const backend = setUp('STAFF');
    const fixture = TestBed.createComponent(AdminCustomerDetailComponent);
    fixture.componentRef.setInput('id', '2');
    fixture.detectChanges();
    backend.expectOne('/api/admin/customers/2').flush(LINA_DETAIL);
    fixture.detectChanges();

    expect(el(fixture).querySelector('.balance')?.textContent).toContain('120');
    expect(el(fixture).querySelector('form.adjust')).toBeNull();
    expect(el(fixture).textContent).toContain('Only the store admin can add or remove points');
  });
});
