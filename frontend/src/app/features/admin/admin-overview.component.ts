import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { AdminService } from '../../core/api/admin.service';
import { ORDER_STATUS_TEXT } from '../../core/models/order';
import { loadState } from '../account/load-state';
import { restock } from './restock-dialog.component';
import { SkeletonComponent } from '../../shared/skeleton.component';

/** /admin: the store at a glance (one GET /api/admin/dashboard), each number linking to where you act on it. */
@Component({
  selector: 'app-admin-overview',
  imports: [SkeletonComponent, CurrencyPipe, DatePipe, RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './admin-overview.component.html',
  styleUrl: './admin-overview.component.scss',
})
export class AdminOverviewComponent {
  private readonly dialog = inject(MatDialog);
  readonly statusText = ORDER_STATUS_TEXT;
  readonly state = loadState(inject(AdminService).getDashboard(), "Couldn't load the dashboard.");

  /** New stock per product id after a restock here (the dashboard itself isn't reloaded). */
  readonly restocked = signal(new Map<number, number>());

  stockOf(p: { productId: number; stockQuantity: number }): number {
    return this.restocked().get(p.productId) ?? p.stockQuantity;
  }

  restock(p: { productId: number; name: string; stockQuantity: number }): void {
    restock(this.dialog, { productId: p.productId, name: p.name, stockQuantity: this.stockOf(p) }).subscribe((saved) => {
      if (saved) {
        this.restocked.update((m) => new Map(m).set(p.productId, saved.stockQuantity));
      }
    });
  }
}
