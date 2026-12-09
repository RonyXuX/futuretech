import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ExportData, openExport } from './export-dialog.component';

/** The admin area's frame (admin and staff): a header with the section tabs, the page below. */
@Component({
  selector: 'app-admin-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, MatIconModule, MatButtonModule],
  template: `
    <header class="ft-page-header">
      <div class="ft-page-header-inner">
        <div>
          <p class="ft-eyebrow">{{ isAdmin() ? 'Admin' : 'Staff' }}</p>
          <h1>Store management</h1>
        </div>
        <nav class="tabs" aria-label="Admin sections">
          @for (tab of tabs(); track tab.path) {
            <a [routerLink]="tab.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: tab.exact }"
               ariaCurrentWhenActive="page">
              <mat-icon>{{ tab.icon }}</mat-icon> {{ tab.label }}
            </a>
          }
          <!-- exports hold money and customers' contact details: admin only (also enforced by the backend) -->
          @if (isAdmin()) {
            <button mat-stroked-button type="button" class="export" (click)="export()">
              <mat-icon>download</mat-icon> Export
            </button>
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
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  readonly isAdmin = inject(AuthService).isAdmin;

  private readonly allTabs = [
    { path: '/admin', label: 'Overview', icon: 'dashboard', exact: true },
    { path: '/admin/orders', label: 'Orders', icon: 'receipt_long', exact: false },
    { path: '/admin/customers', label: 'Customers', icon: 'group', exact: false },
    { path: '/admin/products', label: 'Products', icon: 'inventory_2', exact: false },
    { path: '/admin/reports', label: 'Reports', icon: 'analytics', exact: false, adminOnly: true },
    { path: '/admin/staff', label: 'Staff', icon: 'badge', exact: false, adminOnly: true },
  ];

  readonly tabs = computed(() => this.allTabs.filter((tab) => this.isAdmin() || !tab.adminOnly));

  export(): void {
    openExport(this.dialog, exportDataFor(this.router.url, this.router));
  }
}

/** The open list decides what the pop-up pre-selects, and its URL filters carry over (the file = what the page shows). */
export function exportDataFor(url: string, router: Router): ExportData {
  const tree = router.parseUrl(url);
  const path = '/' + (tree.root.children['primary']?.segments.map((s) => s.path).join('/') ?? '');
  const pick = (keys: string[]) => Object.fromEntries(keys.filter((k) => tree.queryParams[k]).map((k) => [k, String(tree.queryParams[k])]));

  if (path === '/admin/orders') {
    const filters = pick(['status', 'search']);
    return { kind: 'orders', filters: { orders: filters, sales: filters } };
  }
  if (path === '/admin/customers') {
    return { kind: 'customers', filters: { customers: pick(['search']) } };
  }
  if (path === '/admin/products') {
    return { kind: 'products', filters: { products: pick(['search', 'category', 'active']) } };
  }
  if (path === '/admin/reports') {
    // the report page's period carries over to its CSV
    const period = tree.queryParams['period'];
    return { kind: 'sales-report', filters: {}, period: typeof period === 'string' ? period : undefined };
  }
  // Overview, Staff and the detail pages: no list filters; sales is what an owner usually wants
  return { kind: 'sales', filters: {} };
}
