import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { AccountService } from '../../core/api/account.service';
import { PointEntry, pointText } from '../../core/models/account';
import { loadState } from './load-state';
import { SkeletonComponent } from '../../shared/skeleton.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';

@Component({
  selector: 'app-account-points',
  imports: [EmptyStateComponent, SkeletonComponent, DatePipe, RouterLink, MatIconModule],
  template: `
    @let s = state();
    @switch (s.status) {
      @case ('loading') { <app-skeleton kind="rows" [count]="3" label="Loading your points…" /> }
      @case ('error') { <p class="error" role="alert">{{ s.message }}</p> }
      @case ('ready') {
        <div class="balance">
          <mat-icon>stars</mat-icon>
          <div>
            <strong>{{ s.value.available }} points to use</strong>
            @if (s.value.pending > 0) {
              <p class="pending">+ {{ s.value.pending }} pending
                @if (s.value.nextAvailableAt) { (the next ones from {{ s.value.nextAvailableAt | date: 'mediumDate' }}) }
                @else { (usable 30 days after delivery) }
              </p>
            }
            <p class="muted">1 point for every whole dollar you pay. At checkout, 100 points = $1 off
              (from 500 points, up to 20% of an order).</p>
          </div>
        </div>

        <h3>History</h3>
        @if (s.value.history.length === 0) {
          <app-empty-state icon="stars" title="No points yet"
                           text="You earn 1 point for every whole dollar you spend. Your first order will add some." />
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
                @if (e.points > 0 && isPending(e)) { <span class="tag">Pending</span> }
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
    .pending { margin: 2px 0; color: var(--ft-accent); font-weight: 600; }
    .tag { padding: 1px 8px; border: 1px solid var(--ft-accent); border-radius: 999px; color: var(--ft-accent); font-size: 0.75rem; }
    .amount { color: var(--ft-success); }
    .amount.minus { color: var(--ft-error-text); }
  `,
})
export class AccountPointsComponent {
  readonly pointText = pointText;

  isPending(entry: PointEntry): boolean {
    return entry.availableAt === null || new Date(entry.availableAt) > new Date();
  }
  readonly state = loadState(inject(AccountService).getPoints(), "Couldn't load your points.");
}
