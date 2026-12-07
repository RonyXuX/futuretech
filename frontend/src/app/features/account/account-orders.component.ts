import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { OrderService } from '../../core/api/order.service';
import { ORDER_STATUS_TEXT } from '../../core/models/order';
import { loadState } from './load-state';

/** The customer's orders, newest first; each opens its order page. */
@Component({
  selector: 'app-account-orders',
  imports: [CurrencyPipe, DatePipe, RouterLink, MatButtonModule, MatIconModule],
  template: `
    @let s = state();
    @switch (s.status) {
      @case ('loading') { <p class="muted">Loading your orders…</p> }
      @case ('error') { <p class="error" role="alert">{{ s.message }}</p> }
      @case ('ready') {
        @if (s.value.length === 0) {
          <div class="empty">
            <p>You haven't ordered anything yet.</p>
            <a mat-flat-button routerLink="/shop">Go to the shop</a>
          </div>
        } @else {
          <ul class="list">
            @for (o of s.value; track o.id) {
              <li>
                <a class="row-link" [routerLink]="['/orders', o.id]">
                  <span class="grow">
                    <strong>Order #{{ o.id }}</strong>
                    <span class="muted">{{ o.createdAt | date: 'mediumDate' }} · {{ o.itemCount }}
                      {{ o.itemCount === 1 ? 'item' : 'items' }}</span>
                  </span>
                  <span class="status" [class.off]="o.status === 'CANCELLED'">{{ statusText[o.status] }}</span>
                  <span class="amount">{{ o.totalAmount | currency }}</span>
                  <mat-icon aria-hidden="true">chevron_right</mat-icon>
                </a>
              </li>
            }
          </ul>
        }
      }
    }
  `,
  styleUrl: './account-tabs.scss',
})
export class AccountOrdersComponent {
  readonly statusText = ORDER_STATUS_TEXT;
  readonly state = loadState(inject(OrderService).listOrders(), "Couldn't load your orders.");
}
