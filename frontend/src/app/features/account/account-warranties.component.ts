import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { AccountService } from '../../core/api/account.service';
import { Warranty } from '../../core/models/account';
import { loadState } from './load-state';
import { SkeletonComponent } from '../../shared/skeleton.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';

/** Under this many days left, the warranty is marked "Ends soon". */
export const ENDS_SOON_DAYS = 30;

/** Active ones first (the ones ending soonest on top), then expired ones (most recent first). */
export function sortWarranties(all: Warranty[]): Warranty[] {
  return [...all].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'ACTIVE' ? -1 : 1;
    }
    return a.status === 'ACTIVE' ? a.daysLeft - b.daysLeft : b.expiryDate.localeCompare(a.expiryDate);
  });
}

@Component({
  selector: 'app-account-warranties',
  imports: [EmptyStateComponent, SkeletonComponent, DatePipe, RouterLink],
  template: `
    @let s = state();
    @switch (s.status) {
      @case ('loading') { <app-skeleton kind="rows" [count]="3" label="Loading your warranties…" /> }
      @case ('error') { <p class="error" role="alert">{{ s.message }}</p> }
      @case ('ready') {
        @if (s.value.length === 0) {
          <app-empty-state icon="verified_user" title="No warranties yet"
                           text="Every product you buy gets a warranty, with its end date shown here." />
        } @else {
          <ul class="list">
            @for (w of s.value; track w.warrantyId) {
              <li>
                <span class="grow">
                  <a class="row-link" [routerLink]="['/shop/product', w.productId]"><strong>{{ w.productName }}</strong></a>
                  <span class="muted">
                    {{ w.startDate | date: 'mediumDate' }} to {{ w.expiryDate | date: 'mediumDate' }} ·
                    <a [routerLink]="['/orders', w.orderId]">Order #{{ w.orderId }}</a>
                  </span>
                </span>
                @if (w.status === 'EXPIRED') {
                  <span class="status off">Expired</span>
                } @else if (w.daysLeft <= endsSoon) {
                  <span class="status soon">Ends soon · {{ w.daysLeft }} {{ w.daysLeft === 1 ? 'day' : 'days' }}</span>
                } @else {
                  <span class="status">Active · {{ w.daysLeft }} days left</span>
                }
              </li>
            }
          </ul>
        }
      }
    }
  `,
  styleUrl: './account-tabs.scss',
  styles: `.muted a { color: inherit; }`,
})
export class AccountWarrantiesComponent {
  readonly endsSoon = ENDS_SOON_DAYS;
  readonly state = loadState(inject(AccountService).getWarranties().pipe(map(sortWarranties)),
    "Couldn't load your warranties.");
}
