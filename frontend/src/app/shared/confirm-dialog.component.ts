import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { Observable } from 'rxjs';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirm: string;
  /** label of the button that does nothing */
  cancel?: string;
  /** false = a normal (not red) confirm button, for steps that are routine but still final */
  danger?: boolean;
}

/** "Are you sure?" before something that can't be undone. Emits true only when confirmed. */
export function confirmAction(dialog: MatDialog, options: ConfirmOptions): Observable<boolean | undefined> {
  return dialog.open<ConfirmDialogComponent, ConfirmOptions, boolean>(ConfirmDialogComponent, {
    data: options,
    width: '420px',
    maxWidth: '95vw',
  }).afterClosed();
}

@Component({
  selector: 'app-confirm-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content><p>{{ data.message }}</p></mat-dialog-content>
    <mat-dialog-actions align="end">
      <!-- the safe choice gets the focus, so pressing Enter doesn't do the risky thing -->
      <button mat-button [mat-dialog-close]="false" cdkFocusInitial>{{ data.cancel ?? 'Keep it' }}</button>
      <button mat-flat-button [class.danger]="data.danger !== false" [mat-dialog-close]="true">{{ data.confirm }}</button>
    </mat-dialog-actions>
  `,
  // 15% darker than --ft-danger: white text on the plain red was 3.9:1, below the 4.5:1 that small text needs
  styles: `.danger { background: color-mix(in srgb, var(--ft-danger) 85%, #000); color: #fff; }`,
})
export class ConfirmDialogComponent {
  readonly data = inject<ConfirmOptions>(MAT_DIALOG_DATA);
}
