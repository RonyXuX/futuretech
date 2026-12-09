import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { Role } from '../../core/models/auth';
import { actAs } from '../../testing/act-as';
import { AdminLayoutComponent, exportDataFor } from './admin-layout.component';
import { ExportData, ExportDialogComponent, isoDay, periodRange } from './export-dialog.component';

describe('admin export: which list, which filters', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));
  const dataFor = (url: string) => exportDataFor(url, TestBed.inject(Router));

  it('the Orders tab pre-selects orders and passes its status + search to orders AND sales lines', () => {
    expect(dataFor('/admin/orders?status=PLACED&search=lina&page=2')).toEqual({
      kind: 'orders',
      filters: { orders: { status: 'PLACED', search: 'lina' }, sales: { status: 'PLACED', search: 'lina' } },
    });
  });

  it('the Products and Customers tabs pass their own filters (never the page number)', () => {
    expect(dataFor('/admin/products?category=memory&active=false&page=1'))
      .toEqual({ kind: 'products', filters: { products: { category: 'memory', active: 'false' } } });
    expect(dataFor('/admin/customers?search=haddad')).toEqual({ kind: 'customers', filters: { customers: { search: 'haddad' } } });
  });

  it('the Overview and detail pages pre-select sales lines with no filters', () => {
    expect(dataFor('/admin')).toEqual({ kind: 'sales', filters: {} });
    expect(dataFor('/admin/orders/41')).toEqual({ kind: 'sales', filters: {} });
  });
});

describe('admin export: periods', () => {
  const today = new Date(2026, 11, 9, 22, 30); // 9 Dec 2026, late evening (local time)

  it('counts whole local days back, today included', () => {
    expect(periodRange(7, today)).toEqual({ from: '2026-12-03', to: '2026-12-09' });
    expect(periodRange(30, today)).toEqual({ from: '2026-11-10', to: '2026-12-09' });
    expect(periodRange('year', today)).toEqual({ from: '2026-01-01', to: '2026-12-09' });
    expect(periodRange(null, today)).toEqual({ from: null, to: null });
  });

  it('uses the local date, not the UTC one', () => {
    expect(isoDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('admin export: the Export button', () => {
  function header(role: Role): HTMLElement {
    TestBed.configureTestingModule({ imports: [AdminLayoutComponent], providers: [provideRouter([])] });
    actAs(TestBed.inject(AuthService), role);
    const fixture = TestBed.createComponent(AdminLayoutComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('is there for the admin', () => {
    expect(header('ADMIN').querySelector('.export')?.textContent).toContain('Export');
  });

  it('is hidden from staff (the backend refuses them too)', () => {
    expect(header('STAFF').querySelector('.export')).toBeNull();
  });
});

describe('ExportDialogComponent', () => {
  const close = vi.fn();

  function open(data: ExportData) {
    TestBed.configureTestingModule({
      imports: [ExportDialogComponent],
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
        { provide: MatDialog, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(ExportDialogComponent);
    fixture.detectChanges();
    return { fixture, page: fixture.nativeElement as HTMLElement, backend: TestBed.inject(HttpTestingController) };
  }

  beforeEach(() => {
    close.mockReset();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 9, 12, 0));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('downloads the chosen kind for the last 30 days, with the page filters, and saves it under the server name', () => {
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { page, backend } = open({ kind: 'orders', filters: { orders: { status: 'PLACED' }, sales: { status: 'PLACED' } } });
    expect(page.textContent).toContain('Only what this page shows: Status: PLACED');

    (Array.from(page.querySelectorAll('button')).find((b) => b.textContent?.includes('Download')) as HTMLButtonElement).click();

    const request = backend.expectOne((r) => r.url === '/api/admin/export/orders.csv');
    expect(request.request.params.get('status')).toBe('PLACED');
    expect(request.request.params.get('from')).toBe('2026-11-10');
    expect(request.request.params.get('to')).toBe('2026-12-09');
    expect(request.request.responseType).toBe('blob');
    request.flush(new Blob(['Order\r\n']), {
      headers: { 'Content-Disposition': 'attachment; filename="futuretech-orders-2026-12-09.csv"' },
    });

    const link = clicked.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe('futuretech-orders-2026-12-09.csv');
    expect(close).toHaveBeenCalled();
    clicked.mockRestore();
  });

  it('products and customers have no period; switching kind drops the other list\'s filters', () => {
    const { fixture, page, backend } = open({ kind: 'orders', filters: { orders: { search: 'lina' }, sales: { search: 'lina' } } });
    (Array.from(page.querySelectorAll<HTMLButtonElement>('.kind')).find((b) => b.textContent?.includes('Products')))!.click();
    fixture.detectChanges();
    expect(page.textContent).not.toContain('Orders placed');
    expect(page.textContent).not.toContain('Only what this page shows');

    (Array.from(page.querySelectorAll('button')).find((b) => b.textContent?.includes('Download')) as HTMLButtonElement).click();
    const request = backend.expectOne((r) => r.url === '/api/admin/export/products.csv');
    expect(request.request.params.keys()).toEqual([]);
  });

  it('a failed download says so and keeps the pop-up open', () => {
    const { fixture, page, backend } = open({ kind: 'customers', filters: {} });
    (Array.from(page.querySelectorAll('button')).find((b) => b.textContent?.includes('Download')) as HTMLButtonElement).click();
    backend.expectOne('/api/admin/export/customers.csv').flush(new Blob(), { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(page.querySelector('[role=alert]')?.textContent).toContain("Couldn't create the file");
    expect(close).not.toHaveBeenCalled();
  });
});
