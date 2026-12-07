import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { AccountOrdersComponent } from './account-orders.component';
import { AccountPointsComponent } from './account-points.component';
import { AccountProfileComponent } from './account-profile.component';
import { AccountWarrantiesComponent } from './account-warranties.component';

export type AccountTab = 'orders' | 'warranties' | 'points' | 'profile';

const TABS: AccountTab[] = ['orders', 'warranties', 'points', 'profile'];

/**
 * "My account" (decided, user: a pop-up over the current page, not separate pages).
 * Opening an order or a product navigates, and a dialog closes itself on navigation.
 */
export function openAccountDialog(dialog: MatDialog, tab: AccountTab = 'orders'): void {
  dialog.open(AccountDialogComponent, {
    data: { tab },
    width: '780px',
    maxWidth: '95vw',
    autoFocus: 'dialog',
  });
}

@Component({
  selector: 'app-account-dialog',
  imports: [MatDialogModule, MatTabsModule, MatButtonModule, MatIconModule,
    AccountOrdersComponent, AccountWarrantiesComponent, AccountPointsComponent, AccountProfileComponent],
  templateUrl: './account-dialog.component.html',
  styleUrl: './account-dialog.component.scss',
})
export class AccountDialogComponent {
  readonly selectedIndex = Math.max(0, TABS.indexOf(inject<{ tab: AccountTab }>(MAT_DIALOG_DATA).tab));
}
