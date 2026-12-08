import { Component } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

/** The admin area's frame: a header with the section tabs, the page below. */
@Component({
  selector: 'app-admin-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, MatIconModule],
  template: `
    <header class="ft-page-header">
      <div class="ft-page-header-inner">
        <div>
          <p class="ft-eyebrow">Admin</p>
          <h1>Store management</h1>
        </div>
        <nav class="tabs" aria-label="Admin sections">
          @for (tab of tabs; track tab.path) {
            <a [routerLink]="tab.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: tab.exact }"
               ariaCurrentWhenActive="page">
              <mat-icon>{{ tab.icon }}</mat-icon> {{ tab.label }}
            </a>
          }
        </nav>
      </div>
    </header>
    <div class="ft-page-body">
      <router-outlet />
    </div>
  `,
  styleUrl: './admin-layout.component.scss',
})
export class AdminLayoutComponent {
  readonly tabs = [
    { path: '/admin', label: 'Overview', icon: 'dashboard', exact: true },
    { path: '/admin/orders', label: 'Orders', icon: 'receipt_long', exact: false },
    { path: '/admin/customers', label: 'Customers', icon: 'group', exact: false },
    { path: '/admin/products', label: 'Products', icon: 'inventory_2', exact: false },
  ];
}
