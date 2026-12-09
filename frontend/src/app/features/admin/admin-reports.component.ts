import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { catchError, finalize, map, of, scan, startWith, switchMap } from 'rxjs';
import { AdminService } from '../../core/api/admin.service';
import { saveFile } from '../../core/download/save-file';
import { isApiError } from '../../core/errors/api-error';
import { ReportSummary, SalesReport } from '../../core/models/admin-report';
import { KEEP_SCROLL } from '../../core/scroll/scroll-handling';
import { SkeletonComponent } from '../../shared/skeleton.component';
import { PERIODS, periodRange } from './export-dialog.component';
import { TrendChartComponent } from './trend-chart.component';

/** "All time" is left out: the backend compares with the period before, and caps a report at 10 years. */
export const REPORT_PERIODS = PERIODS.filter((p) => p.days !== null);
const DEFAULT_PERIOD = '30';

/** A KPI's change against the previous period; null when there is nothing to compare with. */
export interface Change {
  direction: 'up' | 'down' | 'flat';
  text: string;
}

/** Percent change, "+12.4%"; the previous value 0 has no percentage (from nothing). */
export function percentChange(current: number, previous: number): Change | null {
  if (previous === 0) {
    return null;
  }
  const pct = (current - previous) / Math.abs(previous) * 100;
  return changeOf(pct, `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`);
}

/** A margin moves in percentage POINTS (15% -> 18% is +3.0 points, not +20%). */
export function pointsChange(current: number | null, previous: number | null): Change | null {
  if (current === null || previous === null) {
    return null;
  }
  const diff = current - previous;
  return changeOf(diff, `${diff > 0 ? '+' : ''}${diff.toFixed(1)} pts`);
}

function changeOf(value: number, text: string): Change {
  return { direction: Math.abs(value) < 0.05 ? 'flat' : value > 0 ? 'up' : 'down', text: Math.abs(value) < 0.05 ? 'No change' : text };
}

type ReportState = { report: SalesReport | null; loading: boolean; error: string | null };

/**
 * /admin/reports?period=: the sales report (admin only). Profit = what customers paid minus what the goods cost us;
 * every number is compared with the period of the same length just before. Print / Save as PDF uses the browser.
 */
@Component({
  selector: 'app-admin-reports',
  imports: [SkeletonComponent, TrendChartComponent, CurrencyPipe, DatePipe, DecimalPipe, RouterLink, MatButtonModule,
    MatIconModule, MatProgressSpinnerModule],
  templateUrl: './admin-reports.component.html',
  styleUrl: './admin-reports.component.scss',
})
export class AdminReportsComponent {
  private readonly admin = inject(AdminService);
  private readonly router = inject(Router);

  readonly period = input(DEFAULT_PERIOD, {
    transform: (v: unknown) => REPORT_PERIODS.some((p) => p.id === v) ? String(v) : DEFAULT_PERIOD,
  });

  readonly periods = REPORT_PERIODS;
  readonly periodLabel = computed(() => REPORT_PERIODS.find((p) => p.id === this.period())!.label);
  readonly downloading = signal(false);
  readonly downloadError = signal<string | null>(null);

  /** The last report stays on screen (faded) while another period loads. */
  readonly state = toSignal(
    toObservable(this.period).pipe(
      switchMap((id) => {
        const range = this.rangeOf(id);
        return this.admin.getSalesReport(range.from, range.to).pipe(
          map((report): Partial<ReportState> => ({ report, loading: false, error: null })),
          catchError((e: unknown) => of<Partial<ReportState>>({
            loading: false, error: isApiError(e) ? e.message : "Couldn't load the report.",
          })),
          startWith<Partial<ReportState>>({ loading: true, error: null }),
        );
      }),
      scan((s: ReportState, change) => ({ ...s, ...change }), { report: null, loading: true, error: null }),
    ),
    { initialValue: { report: null, loading: true, error: null } as ReportState },
  );

  readonly kpis = computed(() => {
    const r = this.state().report;
    if (!r) {
      return [];
    }
    const c = r.current;
    const p = r.previous;
    const money = (v: number) => ({ kind: 'money' as const, value: v });
    const count = (v: number) => ({ kind: 'count' as const, value: v });
    return [
      { label: 'Net revenue', hint: 'What customers paid', ...money(c.netRevenue), change: percentChange(c.netRevenue, p.netRevenue) },
      { label: 'Gross profit', hint: 'Revenue minus the cost of the goods', ...money(c.grossProfit), change: percentChange(c.grossProfit, p.grossProfit) },
      { label: 'Margin', hint: 'Profit out of every $100 of revenue', kind: 'percent' as const, value: c.marginPercent, change: pointsChange(c.marginPercent, p.marginPercent) },
      { label: 'Orders', hint: 'Cancelled ones not counted', ...count(c.orders), change: percentChange(c.orders, p.orders) },
      { label: 'Average order', hint: 'Net revenue per order', ...money(c.averageOrderValue), change: percentChange(c.averageOrderValue, p.averageOrderValue) },
      { label: 'Units sold', hint: 'Pieces shipped out', ...count(c.unitsSold), change: percentChange(c.unitsSold, p.unitsSold) },
    ];
  });

  /** Widest category bar = 100%, so small shares stay visible. */
  readonly maxShare = computed(() => Math.max(1, ...(this.state().report?.categories.map((c) => c.revenueShare) ?? [])));

  hasSales(s: ReportSummary): boolean {
    return s.orders > 0;
  }

  choose(id: string): void {
    void this.router.navigate(['/admin/reports'], {
      queryParams: { period: id === DEFAULT_PERIOD ? null : id },
      state: KEEP_SCROLL,
    });
  }

  print(): void {
    window.print();
  }

  downloadCsv(): void {
    this.downloading.set(true);
    this.downloadError.set(null);
    this.admin.exportCsv('sales-report', this.rangeOf(this.period()))
      .pipe(finalize(() => this.downloading.set(false)))
      .subscribe({
        next: ({ blob, filename }) => saveFile(blob, filename),
        error: () => this.downloadError.set("Couldn't create the file. Please try again."),
      });
  }

  private rangeOf(id: string): { from: string | null; to: string | null } {
    return periodRange(REPORT_PERIODS.find((p) => p.id === id)!.days, new Date());
  }
}
