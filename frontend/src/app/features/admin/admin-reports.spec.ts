import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { SalesReport, ReportSummary } from '../../core/models/admin-report';
import { Role } from '../../core/models/auth';
import { actAs } from '../../testing/act-as';
import { AdminLayoutComponent, exportDataFor } from './admin-layout.component';
import { AdminReportsComponent, percentChange, pointsChange } from './admin-reports.component';
import { ExportDialogComponent } from './export-dialog.component';
import { axisMoney, columnPath, niceCeiling } from './trend-chart.component';

function summary(over: Partial<ReportSummary> = {}): ReportSummary {
  return {
    orders: 10, unitsSold: 14, salesRevenue: 5200, pointsDiscounts: 200, netRevenue: 5000, costOfGoods: 4250,
    grossProfit: 750, marginPercent: 15, averageOrderValue: 500, ...over,
  };
}

const REPORT: SalesReport = {
  from: '2026-11-10', to: '2026-12-09', previousFrom: '2026-10-11', previousTo: '2026-11-09',
  current: summary(),
  previous: summary({ orders: 8, netRevenue: 4000, grossProfit: 480, marginPercent: 12, averageOrderValue: 500 }),
  losses: { pointsDiscounts: 200, cancelledOrders: 1, cancelledRevenue: 99.99, belowCostProducts: 0, belowCostLoss: 0,
    pointsOwed: 12345, pointsOwedValue: 123.45 },
  categories: [
    { category: 'Graphics Cards', unitsSold: 4, revenue: 3000, profit: 330, marginPercent: 11, revenueShare: 60, profitShare: 44 },
    { category: 'Cases', unitsSold: 10, revenue: 2000, profit: 420, marginPercent: 21, revenueShare: 40, profitShare: 56 },
  ],
  topProducts: [{ productId: 7, sku: 'FT-GPU-007', name: 'RTX 4070', category: 'Graphics Cards', unitsSold: 4, revenue: 3000, profit: 330, marginPercent: 11 }],
  lowMarginBestSellers: [],
  unsold: [{ productId: 9, sku: 'FT-PSU-001', name: 'Corsair RM750e', stock: 6, stockValue: 480 }],
  unsoldStockValue: 480,
  trendBucket: 'DAY',
  trend: [
    { start: '2026-12-08', orders: 2, revenue: 900, profit: 120 },
    { start: '2026-12-09', orders: 1, revenue: 300, profit: -20 },
  ],
  insights: ['Net revenue grew 25.0% compared with the previous 30 days.'],
};

describe('sales report: changes vs the previous period', () => {
  it('money and counts change in percent, signed', () => {
    expect(percentChange(5000, 4000)).toEqual({ direction: 'up', text: '+25.0%' });
    expect(percentChange(300, 400)).toEqual({ direction: 'down', text: '-25.0%' });
    expect(percentChange(5, 5)).toEqual({ direction: 'flat', text: 'No change' });
  });

  it('from nothing there is no percentage', () => {
    expect(percentChange(500, 0)).toBeNull();
  });

  it('a loss that shrinks is an improvement (divides by the size of the old value)', () => {
    expect(percentChange(-50, -100)).toEqual({ direction: 'up', text: '+50.0%' });
  });

  it('the margin moves in points', () => {
    expect(pointsChange(15, 12)).toEqual({ direction: 'up', text: '+3.0 pts' });
    expect(pointsChange(15, null)).toBeNull();
  });
});

describe('trend chart geometry', () => {
  it('rounds the axis top up to 1, 2 or 5 x a power of ten', () => {
    expect(niceCeiling(870)).toBe(1000);
    expect(niceCeiling(1200)).toBe(2000);
    expect(niceCeiling(4100)).toBe(5000);
    expect(niceCeiling(0)).toBe(0);
    expect(axisMoney(12000)).toBe('$12K');
    expect(axisMoney(-500)).toBe('-$500');
  });

  it('rounds a column at its data end only, and grows a loss downwards', () => {
    const up = columnPath(10, 12, 200, 100);
    expect(up.startsWith('M10,200V104Q10,100')).toBe(true); // square at the baseline, curve at the top
    const down = columnPath(10, 12, 100, 150);
    expect(down.startsWith('M10,100V146Q10,150')).toBe(true);
    expect(columnPath(10, 12, 100, 100)).toBe(''); // nothing to draw for 0
  });
});

describe('AdminReportsComponent (/admin/reports)', () => {
  function setUp(period?: string) {
    TestBed.configureTestingModule({
      imports: [AdminReportsComponent],
      providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    actAs(TestBed.inject(AuthService), 'ADMIN');
    const fixture = TestBed.createComponent(AdminReportsComponent);
    if (period) {
      fixture.componentRef.setInput('period', period);
    }
    fixture.detectChanges();
    return { fixture, page: fixture.nativeElement as HTMLElement, backend: TestBed.inject(HttpTestingController) };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 9, 12, 0));
  });

  afterEach(() => vi.useRealTimers());

  it('asks for the last 30 days by default and shows the KPIs with their change, insights, chart and tables', () => {
    const { fixture, page, backend } = setUp();
    const request = backend.expectOne((r) => r.url === '/api/admin/reports/sales');
    expect(request.request.params.get('from')).toBe('2026-11-10');
    expect(request.request.params.get('to')).toBe('2026-12-09');
    request.flush(REPORT);
    fixture.detectChanges();

    const kpis = Array.from(page.querySelectorAll('.kpi')).map((k) => k.textContent!.replace(/\s+/g, ' '));
    expect(kpis[0]).toContain('Net revenue');
    expect(kpis[0]).toContain('$5,000');
    expect(kpis[0]).toContain('+25.0%');
    expect(kpis[2]).toContain('15.0%');
    expect(kpis[2]).toContain('+3.0 pts');
    expect(page.querySelector('.change[data-direction=up] mat-icon')?.textContent).toContain('trending_up');
    expect(page.textContent).toContain('Net revenue grew 25.0%');
    expect(page.querySelectorAll('app-trend-chart path.revenue').length).toBe(2);
    expect(page.querySelector('app-trend-chart path.profit:last-of-type')).not.toBeNull();
    expect(page.textContent).toContain('Graphics Cards');
    expect(page.textContent).toContain('$480.00 at cost');
    expect(page.textContent).toContain('12,345 points owed');
  });

  it('another period goes into the request; a bad one in the URL means 30 days', () => {
    setUp('7').backend.expectOne((r) => r.params.get('from') === '2026-12-03');
    TestBed.resetTestingModule();
    setUp('all').backend.expectOne((r) => r.params.get('from') === '2026-11-10');
  });

  it('a period pill puts the period in the URL (30 days = the default, left out)', () => {
    const { page } = setUp();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    (Array.from(page.querySelectorAll<HTMLButtonElement>('.pill')).find((b) => b.textContent?.includes('90')))!.click();
    expect(navigate.mock.calls[0][1]?.queryParams).toEqual({ period: '90' });
  });

  it('an error is shown in place', () => {
    const { fixture, page, backend } = setUp();
    backend.expectOne((r) => r.url === '/api/admin/reports/sales').flush(
      { title: 'Bad Request', detail: 'Pick a period of at most 10 years.' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(page.querySelector('[role=alert]')?.textContent).toContain('10 years');
  });
});

describe('sales report: access and export', () => {
  function tabs(role: Role): string {
    TestBed.configureTestingModule({ imports: [AdminLayoutComponent], providers: [provideRouter([])] });
    actAs(TestBed.inject(AuthService), role);
    const fixture = TestBed.createComponent(AdminLayoutComponent);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('.tabs')!.textContent!;
  }

  it('only the admin has a Reports tab (profit and costs stay with the owner)', () => {
    expect(tabs('ADMIN')).toContain('Reports');
    TestBed.resetTestingModule();
    expect(tabs('STAFF')).not.toContain('Reports');
  });

  it('Export on the Reports page pre-selects the sales report with the page\'s period', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    expect(exportDataFor('/admin/reports?period=90', TestBed.inject(Router))).toEqual({ kind: 'sales-report', filters: {}, period: '90' });
  });

  it('the Export pop-up has no "All time" for the sales report and downloads it for the period', () => {
    TestBed.configureTestingModule({
      imports: [ExportDialogComponent],
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: { kind: 'sales-report', filters: {}, period: 'all' } },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
        { provide: MatDialog, useValue: {} },
      ],
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 9, 12, 0));
    const fixture = TestBed.createComponent(ExportDialogComponent);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).not.toContain('All time');
    expect(page.querySelector('.pill.active')?.textContent).toContain('Last 30 days');

    (Array.from(page.querySelectorAll('button')).find((b) => b.textContent?.includes('Download')) as HTMLButtonElement).click();
    const request = TestBed.inject(HttpTestingController).expectOne((r) => r.url === '/api/admin/export/sales-report.csv');
    expect(request.request.params.get('from')).toBe('2026-11-10');
    vi.useRealTimers();
  });
});
