import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, input, signal } from '@angular/core';
import { TrendPoint } from '../../core/models/admin-report';

const WIDTH = 720;
const HEIGHT = 240;
const PAD = { top: 12, right: 8, bottom: 28, left: 56 };
const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;
const MAX_BAR = 12;
const GAP = 2;
const RADIUS = 4;

/** A round axis top: 1, 2 or 5 x a power of ten, at least `value`. */
export function niceCeiling(value: number): number {
  if (value <= 0) {
    return 0;
  }
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((m) => m * power >= value)!;
  return step * power;
}

/** "$12K" on the axis from 10,000 up, "$800" below. */
export function axisMoney(value: number): string {
  const abs = Math.abs(value);
  const text = abs >= 10_000 ? `${Math.round(abs / 1000)}K` : abs.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return (value < 0 ? '-$' : '$') + text;
}

/**
 * A column from the baseline to `end`, rounded only at the data end (square at the baseline).
 * Negative values (a day sold at a loss) grow downwards, rounded at the bottom.
 */
export function columnPath(x: number, width: number, baseline: number, end: number): string {
  const height = Math.abs(baseline - end);
  if (height < 0.5) {
    return '';
  }
  const r = Math.min(RADIUS, width / 2, height);
  if (end < baseline) {
    return `M${x},${baseline}V${end + r}Q${x},${end} ${x + r},${end}H${x + width - r}Q${x + width},${end} ${x + width},${end + r}V${baseline}Z`;
  }
  return `M${x},${baseline}V${end - r}Q${x},${end} ${x + r},${end}H${x + width - r}Q${x + width},${end} ${x + width},${end - r}V${baseline}Z`;
}

/**
 * Revenue and profit per day or week: two thin columns per period on ONE dollar axis (same unit, so no second axis).
 * Colors (--ft-chart-revenue / --ft-chart-profit) were checked for colour-blind separation in both modes; the legend,
 * the tooltip and the table view mean no value depends on colour or on hovering.
 */
@Component({
  selector: 'app-trend-chart',
  imports: [CurrencyPipe, DatePipe],
  template: `
    <div class="legend" aria-hidden="true">
      <span><i class="key revenue"></i> Net revenue</span>
      <span><i class="key profit"></i> Gross profit</span>
    </div>
    <div class="frame" tabindex="0" role="group" [attr.aria-label]="summary()"
         (keydown.arrowRight)="move(1, $event)" (keydown.arrowLeft)="move(-1, $event)" (blur)="hovered.set(null)"
         (focus)="hovered.set(hovered() ?? last())" (mouseleave)="hovered.set(null)">
      <svg [attr.viewBox]="'0 0 ' + width + ' ' + height" aria-hidden="true">
        @for (tick of scale().ticks; track tick.value) {
          <line class="grid" [attr.x1]="pad.left" [attr.x2]="width - pad.right" [attr.y1]="tick.y" [attr.y2]="tick.y"></line>
          <text class="tick" [attr.x]="pad.left - 8" [attr.y]="tick.y + 4" text-anchor="end">{{ tick.label }}</text>
        }
        <line class="baseline" [attr.x1]="pad.left" [attr.x2]="width - pad.right" [attr.y1]="scale().zero" [attr.y2]="scale().zero"></line>
        @for (bar of bars(); track bar.point.start; let i = $index) {
          <g [class.dim]="hovered() !== null && hovered() !== i">
            <path class="revenue" [attr.d]="bar.revenue"></path>
            <path class="profit" [attr.d]="bar.profit"></path>
          </g>
          <!-- the hit target is the whole slot, not the thin column -->
          <rect class="hit" [attr.x]="bar.slotX" [attr.y]="pad.top" [attr.width]="bar.slotW" [attr.height]="plotH"
                (mouseenter)="hovered.set(i)"></rect>
        }
        @for (label of xLabels(); track label.x) {
          <text class="tick" [attr.x]="label.x" [attr.y]="height - 8" [attr.text-anchor]="label.anchor">{{ label.text }}</text>
        }
      </svg>
      @if (hoveredPoint(); as h) {
        <div class="tooltip" [style.left.%]="h.leftPercent" role="status">
          <span class="when">{{ bucket() === 'DAY' ? (h.point.start | date: 'EEE d MMM') : 'Week of ' + (h.point.start | date: 'd MMM') }}</span>
          <span class="row"><i class="line revenue"></i><strong>{{ h.point.revenue | currency }}</strong> net revenue</span>
          <span class="row"><i class="line profit"></i><strong>{{ h.point.profit | currency }}</strong> gross profit</span>
          <span class="row muted">{{ h.point.orders }} {{ h.point.orders === 1 ? 'order' : 'orders' }}</span>
        </div>
      }
    </div>
    <details class="table-view">
      <summary>Show as a table</summary>
      <table>
        <thead><tr><th>{{ bucket() === 'DAY' ? 'Day' : 'Week of' }}</th><th>Orders</th><th>Net revenue</th><th>Gross profit</th></tr></thead>
        <tbody>
          @for (p of points(); track p.start) {
            <tr><td>{{ p.start | date: 'd MMM y' }}</td><td>{{ p.orders }}</td><td>{{ p.revenue | currency }}</td><td>{{ p.profit | currency }}</td></tr>
          }
        </tbody>
      </table>
    </details>
  `,
  styles: `
    :host { display: block; }
    .legend { display: flex; gap: 18px; margin-bottom: 8px; color: var(--ft-text-muted); font-size: 0.85rem; }
    .legend span { display: inline-flex; align-items: center; gap: 6px; }
    .key { display: inline-block; width: 10px; height: 10px; border-radius: 2px; }
    .frame { position: relative; border-radius: 8px; }
    svg { display: block; width: 100%; height: auto; overflow: visible; }
    .grid { stroke: var(--ft-border); stroke-width: 1; }
    .baseline { stroke: var(--ft-text-muted); stroke-width: 1; }
    .tick { fill: var(--ft-text-muted); font-size: 11px; font-variant-numeric: tabular-nums; }
    .revenue { fill: var(--ft-chart-revenue); background: var(--ft-chart-revenue); }
    .profit { fill: var(--ft-chart-profit); background: var(--ft-chart-profit); }
    g { transition: opacity 0.15s; }
    g.dim { opacity: 0.35; }
    .hit { fill: transparent; }
    .tooltip { position: absolute; top: 0; transform: translateX(-50%); display: flex; flex-direction: column; gap: 2px;
      min-width: 170px; padding: 8px 10px; border: 1px solid var(--ft-border); border-radius: 8px; pointer-events: none;
      background: var(--ft-surface-raised); color: var(--ft-text); font-size: 0.8rem; box-shadow: 0 4px 14px rgb(0 0 0 / 0.18); }
    .tooltip .when { color: var(--ft-text-muted); }
    .tooltip .row { display: flex; align-items: center; gap: 6px; }
    .tooltip .muted { color: var(--ft-text-muted); }
    .line { display: inline-block; width: 12px; height: 2px; border-radius: 1px; }
    .table-view { margin-top: 10px; font-size: 0.85rem; }
    .table-view summary { cursor: pointer; color: var(--ft-text-muted); }
    .table-view table { width: 100%; margin-top: 8px; border-collapse: collapse; font-variant-numeric: tabular-nums; }
    .table-view th, .table-view td { padding: 4px 8px; border-bottom: 1px solid var(--ft-border); text-align: right; }
    .table-view th:first-child, .table-view td:first-child { text-align: left; }
  `,
})
export class TrendChartComponent {
  readonly points = input.required<TrendPoint[]>();
  readonly bucket = input<'DAY' | 'WEEK'>('DAY');

  readonly width = WIDTH;
  readonly height = HEIGHT;
  readonly pad = PAD;
  readonly plotH = PLOT_H;
  readonly hovered = signal<number | null>(null);
  readonly last = computed(() => Math.max(0, this.points().length - 1));

  /** Zero sits where the data needs it: at the bottom, or higher when a period made a loss. */
  readonly scale = computed(() => {
    const values = this.points().flatMap((p) => [p.revenue, p.profit]);
    const top = niceCeiling(Math.max(0, ...values)) || 100;
    const bottom = -niceCeiling(-Math.min(0, ...values));
    const y = (v: number) => PAD.top + (top - v) / (top - bottom) * PLOT_H;
    const step = top / 4;
    const ticks = [];
    for (let v = bottom < 0 ? -Math.ceil(-bottom / step) * step : 0; v <= top + 0.001; v += step) {
      ticks.push({ value: v, y: y(v), label: axisMoney(v) });
    }
    return { y, zero: y(0), ticks };
  });

  readonly bars = computed(() => {
    const points = this.points();
    const slotW = PLOT_W / Math.max(1, points.length);
    const barW = Math.max(2, Math.min(MAX_BAR, (slotW - GAP * 3) / 2));
    const { y, zero } = this.scale();
    return points.map((point, i) => {
      const slotX = PAD.left + i * slotW;
      const x = slotX + (slotW - (barW * 2 + GAP)) / 2;
      return {
        point, slotX, slotW,
        revenue: columnPath(x, barW, zero, y(point.revenue)),
        profit: columnPath(x + barW + GAP, barW, zero, y(point.profit)),
      };
    });
  });

  /** First, middle and last period: enough to read the time axis without crowding it. */
  readonly xLabels = computed(() => {
    const bars = this.bars();
    if (bars.length === 0) {
      return [];
    }
    const picks = [...new Set([0, Math.floor((bars.length - 1) / 2), bars.length - 1])];
    return picks.map((i) => ({
      x: bars[i].slotX + bars[i].slotW / 2,
      anchor: i === 0 && bars.length > 1 ? 'start' : i === bars.length - 1 && bars.length > 1 ? 'end' : 'middle',
      text: shortDate(bars[i].point.start),
    }));
  });

  readonly hoveredPoint = computed(() => {
    const i = this.hovered();
    const bar = i === null ? undefined : this.bars()[i];
    if (!bar) {
      return null;
    }
    // keep the tooltip inside the chart near the edges
    const center = (bar.slotX + bar.slotW / 2) / WIDTH * 100;
    return { point: bar.point, leftPercent: Math.min(85, Math.max(15, center)) };
  });

  readonly summary = computed(() => {
    const points = this.points();
    const revenue = points.reduce((s, p) => s + p.revenue, 0);
    const profit = points.reduce((s, p) => s + p.profit, 0);
    const unit = this.bucket() === 'DAY' ? 'day' : 'week';
    return `Revenue and profit per ${unit}, ${points.length} ${unit}s: ${axisMoney(revenue)} revenue, ${axisMoney(profit)} profit. `
      + 'Use the left and right arrow keys to read each one, or open the table below.';
  });

  move(step: number, event: Event): void {
    event.preventDefault();
    const current = this.hovered() ?? (step > 0 ? -1 : this.points().length);
    this.hovered.set(Math.min(this.last(), Math.max(0, current + step)));
  }
}

function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
