import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { AccountService } from '../../core/api/account.service';
import { PointEntry } from '../../core/models/account';
import { loadState } from './load-state';

export function pointText(entry: PointEntry): string {
  switch (entry.reason) {
    case 'EARNED_PURCHASE':
      return `Earned from order #${entry.orderId}`;
    case 'ORDER_CANCELLED':
      return `Order #${entry.orderId} cancelled`;
    case 'ADMIN_ADJUSTMENT':
      return 'Adjusted by the store';
  }
}

@Component({
  selector: 'app-account-points',
  imports: [DatePipe, RouterLink, MatIconModule],
  template: `
    @let s = state();
    @switch (s.status) {
      @case ('loading') { <p class="muted">Loading your points…</p> }
      @case ('error') { <p class="error" role="alert">{{ s.message }}</p> }
      @case ('ready') {
        <div class="balance">
          <mat-icon>stars</mat-icon>
          <div>
            <strong>{{ s.value.balance }} points</strong>
            <p class="muted">You earn 1 point for every whole dollar you spend.</p>
          </div>
        </div>

        <h3>History</h3>
        @if (s.value.history.length === 0) {
          <p class="muted">No points yet. Your first order will add some.</p>
        } @else {
          <ul class="list">
            @for (e of s.value.history; track $index) {
              <li>
                <span class="grow">
                  @if (e.orderId) {
                    <a class="row-link" [routerLink]="['/orders', e.orderId]">{{ pointText(e) }}</a>
                  } @else {
                    <span>{{ pointText(e) }}</span>
                  }
                  <span class="muted">{{ e.createdAt | date: 'mediumDate' }}</span>
                </span>
                <span class="amount" [class.minus]="e.points < 0">{{ e.points > 0 ? '+' : '' }}{{ e.points }}</span>
              </li>
            }
          </ul>
        }
      }
    }
  `,
  styleUrl: './account-tabs.scss',
  styles: `
    .balance {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 16px;
      border: 1px solid var(--ft-primary);
      border-radius: 14px;
      background: color-mix(in srgb, var(--ft-primary) 8%, transparent);
      strong { font-size: 1.5rem; }
      > mat-icon { font-size: 36px; width: 36px; height: 36px; color: var(--ft-primary); }
    }
    .amount { color: var(--ft-success); }
    .amount.minus { color: var(--ft-error-text); }
  `,
})
export class AccountPointsComponent {
  readonly pointText = pointText;
  readonly state = loadState(inject(AccountService).getPoints(), "Couldn't load your points.");
}
