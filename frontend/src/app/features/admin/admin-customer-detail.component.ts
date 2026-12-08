import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, input, numberAttribute, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { catchError, finalize, map, of, startWith, switchMap, tap } from 'rxjs';
import { AdminService } from '../../core/api/admin.service';
import { AuthService } from '../../core/auth/auth.service';
import { isApiError } from '../../core/errors/api-error';
import { pointText } from '../../core/models/account';
import { AdminCustomer, MAX_POINTS_ADJUSTMENT } from '../../core/models/admin';
import { ORDER_STATUS_TEXT } from '../../core/models/order';
import { SkeletonComponent } from '../../shared/skeleton.component';

type CustomerState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: AdminCustomer };

function notZero(control: AbstractControl): ValidationErrors | null {
  return control.value === 0 ? { zero: true } : null;
}

/** /admin/customers/:id: profile, orders, points history, and adding or removing points by hand. */
@Component({
  selector: 'app-admin-customer-detail',
  imports: [SkeletonComponent, CurrencyPipe, DatePipe, ReactiveFormsModule, RouterLink, MatButtonModule, MatIconModule,
    MatProgressSpinnerModule],
  templateUrl: './admin-customer-detail.component.html',
  styleUrl: './admin-customer-detail.component.scss',
})
export class AdminCustomerDetailComponent {
  private readonly admin = inject(AdminService);
  private readonly snackBar = inject(MatSnackBar);
  readonly isAdmin = inject(AuthService).isAdmin;

  readonly id = input.required({ transform: (v: unknown) => numberAttribute(v, 0) });

  readonly statusText = ORDER_STATUS_TEXT;
  readonly pointText = pointText;
  readonly maxAdjustment = MAX_POINTS_ADJUSTMENT;

  /** The customer as the last points change returned it; null = as loaded. */
  private readonly changed = signal<AdminCustomer | null>(null);

  readonly state = toSignal(
    toObservable(this.id).pipe(
      tap(() => this.changed.set(null)),
      switchMap((id) => this.admin.getCustomer(id).pipe(
        map((value): CustomerState => ({ status: 'ready', value })),
        catchError((error: unknown) => of<CustomerState>(
          // an admin's own id is a 404 too: only customer accounts are shown
          isApiError(error) && (error.status === 404 || error.status === 400)
            ? { status: 'not-found' }
            : { status: 'error', message: isApiError(error) ? error.message : "Couldn't load this customer." })),
        startWith<CustomerState>({ status: 'loading' }),
      )),
    ),
    { initialValue: { status: 'loading' } as CustomerState },
  );

  readonly customer = computed(() => {
    const s = this.state();
    return this.changed() ?? (s.status === 'ready' ? s.value : null);
  });

  // Positive adds, negative takes away. Whole points only (the step and the integer check).
  readonly amount = new FormControl<number | null>(null, [Validators.required, Validators.min(-MAX_POINTS_ADJUSTMENT),
    Validators.max(MAX_POINTS_ADJUSTMENT), Validators.pattern(/^-?\d+$/), notZero]);
  readonly form = new FormGroup({ amount: this.amount });
  private readonly amountValue = toSignal(this.amount.valueChanges, { initialValue: null });

  /** What the balance would become; the backend refuses below 0 too (409). */
  readonly newBalance = computed(() => {
    const amount = this.amountValue();
    const c = this.customer();
    return c && typeof amount === 'number' && Number.isInteger(amount) ? c.pointsBalance + amount : null;
  });

  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);

  adjust(customer: AdminCustomer): void {
    const amount = this.amount.value;
    if (this.amount.invalid || amount === null || customer.pointsBalance + amount < 0) {
      this.amount.markAsTouched();
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    this.admin.adjustPoints(customer.id, amount).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (updated) => {
        this.changed.set(updated);
        this.amount.reset();
        this.snackBar.open(`${amount > 0 ? 'Added' : 'Removed'} ${Math.abs(amount)} points. `
          + `${updated.firstName} now has ${updated.pointsBalance}.`, 'OK', { duration: 5000 });
      },
      error: (error: unknown) => {
        const fieldError = isApiError(error) ? error.fieldErrors['amount'] : undefined;
        if (fieldError) {
          this.amount.setErrors({ server: fieldError });
        } else {
          // 409: the balance changed meanwhile (an order or a cancel) and would now go below 0
          this.saveError.set(isApiError(error) ? error.message : "Couldn't change the points. Please try again.");
        }
      },
    });
  }
}
