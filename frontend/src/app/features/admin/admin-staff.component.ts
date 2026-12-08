import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { filter, finalize, map, of, switchMap } from 'rxjs';
import { AdminService } from '../../core/api/admin.service';
import { isApiError } from '../../core/errors/api-error';
import { StaffMember } from '../../core/models/admin';
import { confirmAction } from '../../shared/confirm-dialog.component';
import { showFieldErrors } from '../auth/auth-errors';
import { passwordRules, passwordValidators } from '../auth/password-rules';
import { SkeletonComponent } from '../../shared/skeleton.component';

/**
 * /admin/staff (admin only): the staff accounts, a form to create one with a temporary password, and
 * Disable / Enable. Staff are never deleted (like products), so who did what stays traceable later.
 */
@Component({
  selector: 'app-admin-staff',
  imports: [SkeletonComponent, DatePipe, ReactiveFormsModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './admin-staff.component.html',
  styleUrl: './admin-staff.component.scss',
})
export class AdminStaffComponent {
  private readonly admin = inject(AdminService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  /** null while loading */
  readonly staff = signal<StaffMember[] | null>(null);
  readonly loadError = signal<string | null>(null);

  readonly form = new FormGroup({
    firstName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    lastName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(255)] }),
    password: new FormControl('', { nonNullable: true, validators: passwordValidators }),
  });

  readonly rules = toSignal(
    this.form.controls.password.valueChanges.pipe(map((value) => passwordRules(value))),
    { initialValue: passwordRules('') },
  );

  readonly creating = signal(false);
  readonly createError = signal<string | null>(null);
  /** the account whose Disable/Enable is being saved */
  readonly busyId = signal<number | null>(null);

  constructor() {
    this.admin.listStaff().subscribe({
      next: (list) => this.staff.set(list),
      error: (error: unknown) =>
        this.loadError.set(isApiError(error) ? error.message : "Couldn't load the staff accounts."),
    });
  }

  create(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.creating.set(true);
    this.createError.set(null);
    this.admin.createStaff({ ...v, email: v.email.trim(), firstName: v.firstName.trim(), lastName: v.lastName.trim() })
      .pipe(finalize(() => this.creating.set(false)))
      .subscribe({
        next: (created) => {
          this.staff.update((list) => [created, ...(list ?? [])]);
          this.form.reset();
          this.snackBar.open(`Account created. Give ${created.firstName} the email and the temporary password; `
            + 'they can change it under My profile.', 'OK', { duration: 8000 });
        },
        error: (error: unknown) => {
          if (isApiError(error) && error.status === 409) {
            this.form.controls.email.setErrors({ server: error.message });
            this.form.controls.email.markAsTouched();
          } else if (!showFieldErrors(error, this.form)) {
            this.createError.set(isApiError(error) ? error.message : "Couldn't create the account. Please try again.");
          }
        },
      });
  }

  /** Disabling asks first (it logs them out at once); enabling again doesn't. */
  setEnabled(member: StaffMember, enabled: boolean): void {
    const ask = enabled ? of(true) : confirmAction(this.dialog, {
      title: `Disable ${member.firstName} ${member.lastName}?`,
      message: `${member.firstName} is logged out on every device and can't log in until you enable the account again.`,
      confirm: 'Disable account',
      cancel: 'Keep it',
    });
    ask.pipe(
      filter((yes) => yes === true),
      switchMap(() => {
        this.busyId.set(member.id);
        return this.admin.setStaffEnabled(member.id, enabled).pipe(finalize(() => this.busyId.set(null)));
      }),
    ).subscribe({
      next: (updated) => {
        this.staff.update((list) => (list ?? []).map((s) => (s.id === updated.id ? updated : s)));
        this.snackBar.open(`${updated.firstName}'s account is ${updated.enabled ? 'enabled' : 'disabled'}.`, 'OK',
          { duration: 5000 });
      },
      error: (error: unknown) => this.snackBar.open(
        isApiError(error) ? error.message : "Couldn't change the account. Please try again.", 'OK', { duration: 6000 }),
    });
  }
}
