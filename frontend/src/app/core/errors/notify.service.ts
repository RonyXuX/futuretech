import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

/** Short messages at the bottom of the screen, styled with the theme (see .ft-snack-* in styles.scss). */
@Injectable({ providedIn: 'root' })
export class NotifyService {
  private readonly snackBar = inject(MatSnackBar);

  error(message: string): void {
    this.snackBar.open(message, 'Close', { duration: 7000, panelClass: 'ft-snack-error' });
  }

  success(message: string): void {
    this.snackBar.open(message, 'OK', { duration: 4000, panelClass: 'ft-snack-success' });
  }
}
