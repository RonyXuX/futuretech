import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { finalize, Observable } from 'rxjs';
import { AdminService } from '../../core/api/admin.service';
import { isApiError } from '../../core/errors/api-error';
import { AdminProduct } from '../../core/models/admin-product';

export interface RestockData {
  productId: number;
  name: string;
  stockQuantity: number;
}

const MAX_CHANGE = 10_000;

/** Opens the pop-up; emits the updated product, or undefined if closed without saving. */
export function restock(dialog: MatDialog, data: RestockData): Observable<AdminProduct | undefined> {
  return dialog.open<RestockDialogComponent, RestockData, AdminProduct>(RestockDialogComponent, {
    data, width: '400px', maxWidth: '95vw',
  }).afterClosed();
}

/**
 * Adds pieces to the stock (a delivery came in) or removes them (a minus number). The backend adds to the
 * current stock instead of overwriting it, so a sale made meanwhile still counts.
 */
@Component({
  selector: 'app-restock-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatProgressSpinnerModule],
  template: `
    <h2 mat-dialog-title>Restock</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <p class="name">{{ data.name }}</p>
        <p class="muted">In stock now: <strong>{{ data.stockQuantity }}</strong></p>
        <div class="quick">
          @for (n of [5, 10, 25]; track n) {
            <button type="button" class="pill" (click)="amount.setValue(n)">+{{ n }}</button>
          }
        </div>
        <label for="restock-amount">Pieces to add</label>
        <input id="restock-amount" type="number" step="1" formControlName="amount" placeholder="e.g. 10 or -2"
               cdkFocusInitial>
        @if (newStock() !== null) {
          @if (newStock()! < 0) {
            <p class="error">Only {{ data.stockQuantity }} in stock: you can remove at most {{ data.stockQuantity }}.</p>
          } @else {
            <p class="muted">New stock: <strong>{{ newStock() }}</strong></p>
          }
        }
        @if (amount.touched && amount.invalid) {
          <p class="error">{{ amount.getError('server') ?? 'Enter a whole number other than 0 (a minus removes).' }}</p>
        }
        @if (error(); as e) {
          <p class="error" role="alert">{{ e }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          @if (saving()) { <mat-spinner diameter="18"></mat-spinner> } @else { Save stock }
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .name { margin: 0 0 4px; font-weight: 700; }
    .muted { margin: 0 0 12px; color: var(--ft-text-muted); }
    .quick { display: flex; gap: 8px; margin-bottom: 14px; }
    .pill { height: 32px; padding: 0 14px; border: 1px solid var(--ft-border); border-radius: 999px;
      background: var(--ft-surface); color: var(--ft-text); font: inherit; font-weight: 600; cursor: pointer; }
    .pill:hover, .pill:focus-visible { border-color: var(--ft-primary); color: var(--ft-primary); }
    label { display: block; margin-bottom: 6px; font-weight: 600; }
    input { box-sizing: border-box; width: 100%; padding: 9px 12px; margin-bottom: 10px; border: 1px solid var(--ft-border);
      border-radius: 10px; background: var(--ft-bg); color: var(--ft-text); font: inherit; color-scheme: dark; }
    input:focus { outline: 0; border-color: var(--ft-primary); }
    .error { margin: 0 0 8px; color: var(--ft-error-text); font-size: 0.85rem; }
  `,
})
export class RestockDialogComponent {
  private readonly admin = inject(AdminService);
  private readonly dialogRef = inject<MatDialogRef<RestockDialogComponent, AdminProduct>>(MatDialogRef);
  readonly data = inject<RestockData>(MAT_DIALOG_DATA);

  readonly amount = new FormControl<number | null>(null, [Validators.required, Validators.pattern(/^-?\d+$/),
    Validators.min(-MAX_CHANGE), Validators.max(MAX_CHANGE), (c) => c.value === 0 ? { zero: true } : null]);
  readonly form = new FormGroup({ amount: this.amount });
  private readonly value = toSignal(this.amount.valueChanges, { initialValue: null });

  readonly newStock = computed(() => {
    const v = this.value();
    return typeof v === 'number' && Number.isInteger(v) ? this.data.stockQuantity + v : null;
  });

  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  save(): void {
    const amount = this.amount.value;
    if (this.amount.invalid || amount === null || this.data.stockQuantity + amount < 0) {
      this.amount.markAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.admin.addStock(this.data.productId, amount).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (product) => this.dialogRef.close(product),
      error: (error: unknown) => {
        const fieldError = isApiError(error) ? error.fieldErrors['amount'] : undefined;
        if (fieldError) {
          this.amount.setErrors({ server: fieldError });
        } else {
          // 409: someone bought some meanwhile, so removing this many would go below 0
          this.error.set(isApiError(error) ? error.message : "Couldn't change the stock. Please try again.");
        }
      },
    });
  }
}
