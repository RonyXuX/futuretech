import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Type } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { Role } from '../../core/models/auth';
import { AuthService } from '../../core/auth/auth.service';
import { actAs } from '../../testing/act-as';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { AdminDashboard, AdminOrder, AdminOrderSummary } from '../../core/models/admin';
import { PageResponse } from '../../core/models/page';
import { AdminOrderDetailComponent } from './admin-order-detail.component';
import { AdminOrdersComponent } from './admin-orders.component';
import { AdminOverviewComponent } from './admin-overview.component';

const SARA = { id: 3, email: 'sara.mansour@example.com', firstName: 'Sara', lastName: 'Mansour' };

const ORDER: AdminOrder = {
  customer: SARA,
  order: {
    id: 41, status: 'PLACED', totalAmount: 651.99, subtotalAmount: 651.99, pointsUsed: 0, pointsDiscount: 0, pointsEarned: 651, createdAt: '2026-12-07T21:00:00',
    shipping: { fullName: 'Sara Mansour', address: '12 Hamra Street', city: 'Beirut', phone: '+961 70 123 456' },
    items: [{ productId: 3, sku: 'FT-CPU-003', name: 'Ryzen 7', quantity: 1, unitPrice: 651.99, lineTotal: 651.99,
      warrantyExpiresOn: '2029-12-07' }],
  },
};

function pageOf<T>(content: T[], totalElements = content.length, page = 0, totalPages = 1): PageResponse<T> {
  return { content, page, size: 20, totalElements, totalPages };
}

function row(id: number, status: AdminOrderSummary['order']['status']): AdminOrderSummary {
  return { customer: SARA, order: { id, status, totalAmount: 100, itemCount: 2, createdAt: '2026-12-07T21:00:00' } };
}

function setUp<T>(component: Type<T>, role: Role = 'ADMIN'): { fixture: ComponentFixture<T>; backend: HttpTestingController } {
  TestBed.configureTestingModule({
    imports: [component],
    providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
  });
  actAs(TestBed.inject(AuthService), role);
  return { fixture: TestBed.createComponent(component), backend: TestBed.inject(HttpTestingController) };
}

function text(fixture: ComponentFixture<unknown>): string {
  return (fixture.nativeElement as HTMLElement).textContent!;
}

describe('AdminOverviewComponent (/admin)', () => {
  const DASHBOARD: AdminDashboard = {
    ordersToShip: 2, hiddenProducts: 5, customers: 4,
    today: { orders: 1, revenue: 99.99 }, last7Days: { orders: 3, revenue: 1200 }, last30Days: { orders: 9, revenue: 5000.5 },
    topProducts: [{ productId: 7, name: 'RTX 4070', unitsSold: 3, revenue: 1800 }],
    lowStock: [{ productId: 9, sku: 'FT-PSU-001', name: 'Corsair RM750e', stockQuantity: 0 }],
    recentOrders: [row(41, 'PLACED')],
  };

  it('shows the counts, sales, best sellers, low stock and latest orders, each linking to its page', () => {
    const { fixture, backend } = setUp(AdminOverviewComponent);
    fixture.detectChanges();
    backend.expectOne('/api/admin/dashboard').flush(DASHBOARD);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    const numbers = Array.from(page.querySelectorAll('.number')).map((n) => n.textContent!.trim());
    expect(numbers).toEqual(['2', '1', '4', '5']);
    expect(page.querySelector('a.card')?.getAttribute('href')).toBe('/admin/orders?status=PLACED');
    expect(page.querySelector('.sales')?.textContent).toContain('$5,000.50');
    expect(page.querySelector('a[href="/admin/products/7"]')?.textContent).toContain('RTX 4070');
    expect(page.textContent).toContain('Sold out');
    expect(page.querySelector('a[href="/admin/orders/41"]')).not.toBeNull();
  });

  it('restocking from the low-stock list shows the new number without reloading', () => {
    const { fixture, backend } = setUp(AdminOverviewComponent);
    fixture.detectChanges();
    backend.expectOne('/api/admin/dashboard').flush(DASHBOARD);
    fixture.detectChanges();
    vi.spyOn(TestBed.inject(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => of({ id: 9, stockQuantity: 12 }) } as never);

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.restock')!.click();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.stock')?.textContent).toContain('12 left');
    backend.expectNone('/api/admin/dashboard');
  });
});

describe('AdminOrdersComponent (/admin/orders)', () => {
  it('lists the orders of every customer with status, customer and total', () => {
    const { fixture, backend } = setUp(AdminOrdersComponent);
    fixture.detectChanges();

    backend.expectOne('/api/admin/orders?page=0&size=20').flush(pageOf([row(41, 'PLACED'), row(40, 'CANCELLED')]));
    fixture.detectChanges();

    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('.list a.row');
    expect(rows).toHaveLength(2);
    expect(rows[0].getAttribute('href')).toBe('/admin/orders/41');
    expect(rows[0].textContent).toContain('Sara Mansour');
    expect(rows[0].textContent).toContain('Placed');
    expect(rows[1].textContent).toContain('Cancelled');
  });

  it('the status and page come from the URL; a made-up status means all', () => {
    const { fixture, backend } = setUp(AdminOrdersComponent);
    fixture.componentRef.setInput('status', 'SHIPPED');
    fixture.componentRef.setInput('page', '2');
    fixture.detectChanges();
    backend.expectOne('/api/admin/orders?page=2&size=20&status=SHIPPED').flush(pageOf([row(1, 'SHIPPED')], 41, 2, 3));
    fixture.detectChanges();
    expect(text(fixture)).toContain('Page 3 of 3');

    fixture.componentRef.setInput('status', 'LOST');
    fixture.componentRef.setInput('page', '0');
    fixture.detectChanges();
    backend.expectOne('/api/admin/orders?page=0&size=20').flush(pageOf([]));
    fixture.detectChanges();
    expect(text(fixture)).toContain('No orders.');
  });
});

describe('AdminOrdersComponent search', () => {
  it('the search comes from the URL and is sent with the status; typing updates the URL after a pause', () => {
    vi.useFakeTimers();
    try {
      const { fixture, backend } = setUp(AdminOrdersComponent);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      fixture.componentRef.setInput('status', 'PLACED');
      fixture.componentRef.setInput('search', 'lina');
      fixture.detectChanges();
      backend.expectOne('/api/admin/orders?page=0&size=20&status=PLACED&search=lina').flush(pageOf([]));
      fixture.detectChanges();
      expect(text(fixture)).toContain('No placed orders match "lina".');

      fixture.componentInstance.searchBox.setValue('#41');
      vi.advanceTimersByTime(300);

      expect(navigate).toHaveBeenCalledWith(['/admin/orders'], expect.objectContaining({
        queryParams: { search: '#41', page: null }, queryParamsHandling: 'merge' }));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('AdminOrderDetailComponent (/admin/orders/:id)', () => {
  let fixture: ComponentFixture<AdminOrderDetailComponent>;
  let backend: HttpTestingController;

  beforeEach(() => {
    ({ fixture, backend } = setUp(AdminOrderDetailComponent));
  });

  function open(order: AdminOrder): void {
    fixture.componentRef.setInput('id', String(order.order.id));
    fixture.detectChanges();
    backend.expectOne(`/api/admin/orders/${order.order.id}`).flush(order);
    fixture.detectChanges();
  }

  function buttons(): string[] {
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.actions button'))
      .map((b) => b.textContent!.trim());
  }

  function click(label: string): void {
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.actions button'))
      .find((b) => b.textContent!.includes(label))!.click();
  }

  function answerConfirm(yes: boolean): void {
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(yes) } as never);
  }

  it('shows the items, the customer and the address', () => {
    open(ORDER);

    expect(text(fixture)).toContain('Order #41');
    expect(text(fixture)).toContain('sara.mansour@example.com');
    expect(text(fixture)).toContain('12 Hamra Street');
    expect(text(fixture)).toContain('651 points earned');
  });

  it('only the allowed moves are offered: placed -> ship or cancel, shipped -> delivered, then nothing', () => {
    open(ORDER);
    expect(buttons()).toEqual([expect.stringContaining('Mark shipped'), expect.stringContaining('Cancel order')]);

    answerConfirm(true);
    click('Mark shipped');
    const call = backend.expectOne('/api/admin/orders/41/status');
    expect(call.request.method).toBe('PATCH');
    expect(call.request.body).toEqual({ status: 'SHIPPED' });
    call.flush({ ...ORDER, order: { ...ORDER.order, status: 'SHIPPED' } });
    fixture.detectChanges();
    expect(buttons()).toEqual([expect.stringContaining('Mark delivered')]);

    click('Mark delivered');
    backend.expectOne('/api/admin/orders/41/status').flush({ ...ORDER, order: { ...ORDER.order, status: 'DELIVERED' } });
    fixture.detectChanges();
    expect(buttons()).toEqual([]);
    expect(text(fixture)).toContain('Delivered is a final status');
  });

  it('saying no in the confirm pop-up sends nothing', () => {
    open(ORDER);
    answerConfirm(false);

    click('Cancel order');

    backend.expectNone('/api/admin/orders/41/status');
  });

  it('someone changed it first (409): the reason is shown in place', () => {
    open(ORDER);
    answerConfirm(true);

    click('Cancel order');
    backend.expectOne('/api/admin/orders/41/status').flush(
      { status: 409, detail: "An order can't go from CANCELLED to CANCELLED." }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.error')?.textContent)
      .toContain("An order can't go from CANCELLED to CANCELLED.");
  });

  it('an unknown order: "not found"', () => {
    fixture.componentRef.setInput('id', '999');
    fixture.detectChanges();
    backend.expectOne('/api/admin/orders/999').flush({ status: 404 }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(text(fixture)).toContain('Order not found');
  });
});

describe('the admin area as STAFF', () => {
  it('the Overview has no sales or revenue (the server sends null), but the counts and lists are there', () => {
    const { fixture, backend } = setUp(AdminOverviewComponent, 'STAFF');
    fixture.detectChanges();
    backend.expectOne('/api/admin/dashboard').flush({
      ordersToShip: 2, hiddenProducts: 5, customers: 4, today: null, last7Days: null, last30Days: null,
      topProducts: [{ productId: 7, name: 'RTX 4070', unitsSold: 3, revenue: null }],
      lowStock: [], recentOrders: [row(41, 'PLACED')],
    } satisfies AdminDashboard);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.querySelector('.sales')).toBeNull();
    expect(page.textContent).toContain('3 sold');
    expect(page.textContent).not.toContain('$1,800');
    expect(page.querySelectorAll('.number')).toHaveLength(4);
  });

  it('an order can be shipped but not cancelled', () => {
    const { fixture, backend } = setUp(AdminOrderDetailComponent, 'STAFF');
    fixture.componentRef.setInput('id', '41');
    fixture.detectChanges();
    backend.expectOne('/api/admin/orders/41').flush(ORDER);
    fixture.detectChanges();

    const labels = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.actions button'))
      .map((b) => b.textContent!.trim());
    expect(labels).toEqual([expect.stringContaining('Mark shipped')]);
  });
});
