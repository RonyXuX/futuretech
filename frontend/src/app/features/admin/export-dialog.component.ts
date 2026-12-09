import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { finalize } from 'rxjs';
import { AdminService, ExportKind } from '../../core/api/admin.service';
import { saveFile } from '../../core/download/save-file';

/** What the open admin page passes in: the kind to pre-select and that page's filters (from its URL). */
export interface ExportData {
  kind: ExportKind;
  /** Filters of the open list, by kind they apply to (orders filters also apply to sales lines). */
  filters: Partial<Record<ExportKind, Record<string, string>>>;
  /** A PERIODS id to pre-select (the Reports page passes its own). */
  period?: string;
}

export const EXPORT_KINDS: { kind: ExportKind; label: string; icon: string; hint: string }[] = [
  { kind: 'orders', label: 'Orders', icon: 'receipt_long', hint: 'One row per order: customer, status, subtotal, points, total paid' },
  { kind: 'sales-report', label: 'Sales report', icon: 'analytics', hint: 'Profit, losses, categories, products, trend and insights' },
  { kind: 'sales', label: 'Sales lines', icon: 'point_of_sale', hint: 'One row per product sold: SKU, category, quantity, price' },
  { kind: 'products', label: 'Products & stock', icon: 'inventory_2', hint: 'Every product: price, stock, visible or hidden' },
  { kind: 'customers', label: 'Customers', icon: 'group', hint: 'Contact details, points, orders and total spent' },
];

/** Days back from today, both ends included; null = no limit. 'year' = since 1 January. */
export const PERIODS: { id: string; label: string; days: number | 'year' | null }[] = [
  { id: '7', label: 'Last 7 days', days: 7 },
  { id: '30', label: 'Last 30 days', days: 30 },
  { id: '90', label: 'Last 90 days', days: 90 },
  { id: 'year', label: 'This year', days: 'year' },
  { id: 'all', label: 'All time', days: null },
];

const FILTER_LABELS: Record<string, string> = { status: 'Status', search: 'Search', category: 'Category', active: 'Shown' };

/** YYYY-MM-DD of the LOCAL day (toISOString would give the UTC day, one off in the evening). */
export function isoDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The from/to query values for a period, counted back from `today`. */
export function periodRange(days: number | 'year' | null, today: Date): { from: string | null; to: string | null } {
  if (days === null) {
    return { from: null, to: null };
  }
  const from = days === 'year'
    ? new Date(today.getFullYear(), 0, 1)
    : new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1));
  return { from: isoDay(from), to: isoDay(today) };
}

export function openExport(dialog: MatDialog, data: ExportData): void {
  dialog.open(ExportDialogComponent, { data, width: '480px', maxWidth: '95vw' });
}

/** The admin's "Export" pop-up: pick what, for which period, and download a CSV that opens in Excel. */
@Component({
  selector: 'app-export-dialog',
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  template: `
    <h2 mat-dialog-title>Export to Excel (CSV)</h2>
    <mat-dialog-content>
      <fieldset>
        <legend>What</legend>
        <div class="kinds">
          @for (k of kinds; track k.kind) {
            <button type="button" class="kind" [class.active]="kind() === k.kind" [attr.aria-pressed]="kind() === k.kind"
                    (click)="kind.set(k.kind)">
              <mat-icon aria-hidden="true">{{ k.icon }}</mat-icon>
              <span><strong>{{ k.label }}</strong><small>{{ k.hint }}</small></span>
            </button>
          }
        </div>
      </fieldset>

      @if (usesPeriod()) {
        <fieldset>
          <legend>Orders placed</legend>
          <div class="pills">
            @for (p of periods(); track p.id) {
              <button type="button" class="pill" [class.active]="activePeriod() === p.id" [attr.aria-pressed]="activePeriod() === p.id"
                      (click)="period.set(p.id)">{{ p.label }}</button>
            }
          </div>
        </fieldset>
      }

      @if (filterText(); as text) {
        <p class="filters"><mat-icon aria-hidden="true">filter_alt</mat-icon> Only what this page shows: {{ text }}</p>
      }
      <p class="muted">Opens in Excel or Google Sheets. It holds customer details: keep the file private.</p>
      @if (error(); as e) {
        <p class="error" role="alert">{{ e }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Cancel</button>
      <button mat-flat-button type="button" (click)="download()" [disabled]="busy()">
        @if (busy()) { <mat-spinner diameter="18"></mat-spinner> } @else { <span class="label"><mat-icon>download</mat-icon> Download</span> }
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    fieldset { margin: 0 0 16px; padding: 0; border: 0; }
    legend { margin-bottom: 8px; font-weight: 600; }
    .kinds { display: grid; gap: 8px; }
    .kind { display: flex; align-items: center; gap: 12px; padding: 10px 12px; text-align: left; cursor: pointer;
      border: 1px solid var(--ft-border); border-radius: 10px; background: var(--ft-surface); color: var(--ft-text); font: inherit; }
    .kind span { display: flex; flex-direction: column; }
    .kind small { color: var(--ft-text-muted); }
    .kind mat-icon { color: var(--ft-text-muted); flex-shrink: 0; }
    .kind:hover, .kind:focus-visible { border-color: var(--ft-primary); }
    .kind.active { border-color: var(--ft-primary); background: color-mix(in srgb, var(--ft-primary) 10%, var(--ft-surface)); }
    .kind.active mat-icon { color: var(--ft-primary); }
    .pills { display: flex; flex-wrap: wrap; gap: 8px; }
    .pill { height: 32px; padding: 0 14px; border: 1px solid var(--ft-border); border-radius: 999px; cursor: pointer;
      background: var(--ft-surface); color: var(--ft-text); font: inherit; font-weight: 600; }
    .pill:hover, .pill:focus-visible { border-color: var(--ft-primary); }
    .pill.active { border-color: var(--ft-primary); background: var(--ft-primary); color: var(--ft-on-primary); }
    .filters { display: flex; align-items: center; gap: 6px; margin: 0 0 8px; color: var(--ft-text); }
    .filters mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--ft-primary); }
    .muted { margin: 0; color: var(--ft-text-muted); font-size: 0.85rem; }
    .error { margin: 8px 0 0; color: var(--ft-error-text); }
    .label { display: inline-flex; align-items: center; gap: 6px; }
  `,
})
export class ExportDialogComponent {
  private readonly admin = inject(AdminService);
  private readonly dialogRef = inject(MatDialogRef<ExportDialogComponent>);
  private readonly data = inject<ExportData>(MAT_DIALOG_DATA);

  readonly kinds = EXPORT_KINDS;
  /** The sales report has no "All time": it compares with the period before and stops at 10 years. */
  readonly periods = computed(() => this.kind() === 'sales-report' ? PERIODS.filter((p) => p.days !== null) : PERIODS);
  /** "All time" picked, then Sales report: show and use the default instead. */
  readonly activePeriod = computed(() => this.periods().some((p) => p.id === this.period()) ? this.period() : '30');
  readonly kind = signal<ExportKind>(this.data.kind);
  readonly period = signal(PERIODS.some((p) => p.id === this.data.period) ? this.data.period! : '30');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly usesPeriod = computed(() => this.kind() !== 'products' && this.kind() !== 'customers');
  private readonly filters = computed(() => this.data.filters[this.kind()] ?? {});

  /** "Status: PLACED · Search: lina", or null when the open page has no filter for this kind. */
  readonly filterText = computed(() => {
    const parts = Object.entries(this.filters()).map(([key, value]) =>
      `${FILTER_LABELS[key] ?? key}: ${key === 'active' ? (value === 'true' ? 'visible only' : 'hidden only') : value}`);
    return parts.length ? parts.join(' · ') : null;
  });

  download(): void {
    const days = this.periods().find((p) => p.id === this.activePeriod())!.days;
    const range = this.usesPeriod() ? periodRange(days, new Date()) : { from: null, to: null };
    this.busy.set(true);
    this.error.set(null);
    this.admin.exportCsv(this.kind(), { ...this.filters(), ...range })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: ({ blob, filename }) => {
          saveFile(blob, filename);
          this.dialogRef.close();
        },
        error: () => this.error.set("Couldn't create the file. Please try again."),
      });
  }
}
