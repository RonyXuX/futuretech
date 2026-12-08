import { Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { AdminService } from '../../core/api/admin.service';
import { loadState } from '../account/load-state';

/** /admin: the numbers that need attention, each opening its list. */
@Component({
  selector: 'app-admin-overview',
  imports: [RouterLink, MatIconModule],
  template: `
    <div class="cards">
      @for (card of cards; track card.label) {
        @let s = card.state();
        <a class="card" [routerLink]="card.link" [queryParams]="card.query">
          <mat-icon>{{ card.icon }}</mat-icon>
          <span class="number" aria-live="polite">
            @switch (s.status) {
              @case ('loading') { … }
              @case ('error') { <span class="error" [title]="s.message">–</span> }
              @case ('ready') { {{ s.value }} }
            }
          </span>
          <span class="label">{{ card.label }}</span>
          <span class="hint">{{ card.hint }}</span>
        </a>
      }
    </div>
  `,
  styleUrl: './admin-overview.component.scss',
})
export class AdminOverviewComponent {
  private readonly admin = inject(AdminService);

  // Products and customers link to their lists once F7b / F7c add them
  readonly cards = [
    {
      label: 'Orders to ship', hint: 'Placed and waiting to be shipped', icon: 'local_shipping',
      link: '/admin/orders', query: { status: 'PLACED' },
      state: loadState(this.admin.countOrders('PLACED'), "Couldn't load."),
    },
    {
      label: 'Hidden products', hint: 'Not shown in the shop', icon: 'visibility_off',
      link: null, query: null,
      state: loadState(this.admin.countHiddenProducts(), "Couldn't load."),
    },
    {
      label: 'Customers', hint: 'Customer accounts', icon: 'group',
      link: null, query: null,
      state: loadState(this.admin.countCustomers(), "Couldn't load."),
    },
  ];
}
