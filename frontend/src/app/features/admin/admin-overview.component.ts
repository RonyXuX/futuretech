import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { AdminService } from '../../core/api/admin.service';
import { ORDER_STATUS_TEXT } from '../../core/models/order';
import { loadState } from '../account/load-state';

/** /admin: the store at a glance (one GET /api/admin/dashboard), each number linking to where you act on it. */
@Component({
  selector: 'app-admin-overview',
  imports: [CurrencyPipe, DatePipe, RouterLink, MatIconModule],
  templateUrl: './admin-overview.component.html',
  styleUrl: './admin-overview.component.scss',
})
export class AdminOverviewComponent {
  readonly statusText = ORDER_STATUS_TEXT;
  readonly state = loadState(inject(AdminService).getDashboard(), "Couldn't load the dashboard.");
}
