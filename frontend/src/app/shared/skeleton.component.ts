import { Component, computed, input } from '@angular/core';

/**
 * Grey placeholder shapes shown while data loads, shaped like what is coming (cards, list rows or a
 * detail page), so the page doesn't jump when it arrives. Screen readers hear "Loading…" once.
 */
@Component({
  selector: 'app-skeleton',
  template: `
    <div class="skeleton" role="status" [attr.aria-label]="label()">
      @switch (kind()) {
        @case ('cards') {
          <div class="cards">
            @for (i of items(); track i) {
              <div class="card">
                <span class="bone image"></span>
                <span class="bone line"></span>
                <span class="bone line short"></span>
                <span class="bone price"></span>
              </div>
            }
          </div>
        }
        @case ('rows') {
          <div class="rows">
            @for (i of items(); track i) {
              <div class="row">
                <span class="stack">
                  <span class="bone line"></span>
                  <span class="bone line short"></span>
                </span>
                <span class="bone amount"></span>
              </div>
            }
          </div>
        }
        @default {
          <div class="detail">
            <span class="bone title"></span>
            <div class="columns">
              <span class="bone block"></span>
              <span class="bone block"></span>
            </div>
            @for (i of items(); track i) {
              <span class="bone line"></span>
            }
          </div>
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .bone {
      display: block;
      border-radius: 8px;
      background: linear-gradient(90deg,
        color-mix(in srgb, var(--ft-text) 6%, transparent) 0%,
        color-mix(in srgb, var(--ft-text) 12%, transparent) 50%,
        color-mix(in srgb, var(--ft-text) 6%, transparent) 100%);
      background-size: 200% 100%;
      animation: shimmer 1.4s ease-in-out infinite;
    }
    @keyframes shimmer {
      from { background-position: 100% 0; }
      to { background-position: -100% 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .bone {
        animation: none;
      }
    }
    .line {
      height: 14px;
      width: 85%;
    }
    .short {
      width: 50%;
    }
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
      gap: 20px;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 14px;
      border: 1px solid var(--ft-border);
      border-radius: 16px;
    }
    .image {
      height: 150px;
      border-radius: 12px;
    }
    .price {
      height: 22px;
      width: 40%;
      margin-top: 6px;
    }
    .rows {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 14px 16px;
      border: 1px solid var(--ft-border);
      border-radius: 12px;
    }
    .stack {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 8px;
    }
    .amount {
      height: 18px;
      width: 70px;
    }
    .detail {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .title {
      height: 30px;
      width: 45%;
    }
    .columns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 16px;
    }
    .block {
      height: 160px;
      border-radius: 14px;
    }
  `,
})
export class SkeletonComponent {
  /** cards = product grid, rows = a list, detail = one item's page */
  readonly kind = input<'cards' | 'rows' | 'detail'>('rows');
  readonly count = input(4);
  readonly label = input('Loading…');

  readonly items = computed(() => Array.from({ length: this.count() }, (_, i) => i));
}
