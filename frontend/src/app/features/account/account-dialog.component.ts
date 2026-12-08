import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { NavigationEnd, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { filter } from 'rxjs';
import { AccountOrdersComponent } from './account-orders.component';
import { AccountPointsComponent } from './account-points.component';
import { AccountProfileComponent } from './account-profile.component';
import { AccountWarrantiesComponent } from './account-warranties.component';

export type AccountTab = 'orders' | 'warranties' | 'points' | 'profile';

const TABS: AccountTab[] = ['orders', 'warranties', 'points', 'profile'];

/** "My account" (decided, user: a pop-up over the current page, not separate pages). */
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
  readonly isStoreTeam = inject(AuthService).isStoreTeam();
  readonly selectedIndex = Math.max(0, TABS.indexOf(inject<{ tab: AccountTab }>(MAT_DIALOG_DATA).tab));

  constructor() {
    // Material's closeOnNavigation only reacts to Back/Forward, not to a link clicked inside the dialog
    // (an order, a product, "Go to the shop"), so close on any finished navigation.
    const dialogRef = inject(MatDialogRef);
    inject(Router).events
      .pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => dialogRef.close());
  }
}
