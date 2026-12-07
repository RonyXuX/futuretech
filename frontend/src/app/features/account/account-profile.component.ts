import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { isApiError } from '../../core/errors/api-error';
import { showFieldErrors } from '../auth/auth-errors';
import { passwordRules, passwordValidators } from '../auth/password-rules';

/** Name and phone (email is fixed), and the password change. */
@Component({
  selector: 'app-account-profile',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule],
  templateUrl: './account-profile.component.html',
  styleUrls: ['./account-tabs.scss', './account-profile.component.scss'],
})
export class AccountProfileComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialogRef = inject(MatDialogRef, { optional: true });

  readonly email = this.auth.user()?.email ?? '';

  // Limits as in the backend's UpdateProfileRequest
  readonly profile = new FormGroup({
    firstName: new FormControl(this.auth.user()?.firstName ?? '', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    lastName: new FormControl(this.auth.user()?.lastName ?? '', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    phone: new FormControl(this.auth.user()?.phone ?? '', { nonNullable: true, validators: [Validators.maxLength(30)] }),
  });
  readonly savingProfile = signal(false);
  readonly profileMessage = signal<{ ok: boolean; text: string } | null>(null);

  readonly password = new FormGroup({
    currentPassword: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    newPassword: new FormControl('', { nonNullable: true, validators: passwordValidators }),
  });
  private readonly newPassword = toSignal(this.password.controls.newPassword.valueChanges, { initialValue: '' });
  readonly rules = computed(() => passwordRules(this.newPassword()));
  readonly hidePasswords = signal(true);
  readonly changingPassword = signal(false);
  readonly passwordError = signal<string | null>(null);

  saveProfile(): void {
    if (this.profile.invalid) {
      this.profile.markAllAsTouched();
      return;
    }
    const v = this.profile.getRawValue();
    this.savingProfile.set(true);
    this.profileMessage.set(null);
    this.auth.updateProfile({ firstName: v.firstName.trim(), lastName: v.lastName.trim(), phone: v.phone.trim() || null })
      .pipe(finalize(() => this.savingProfile.set(false)))
      .subscribe({
        next: () => {
          this.profile.markAsPristine();
          this.profileMessage.set({ ok: true, text: 'Saved.' });
        },
        error: (error: unknown) => {
          if (!showFieldErrors(error, this.profile)) {
            this.profileMessage.set({ ok: false, text: isApiError(error) ? error.message : 'Something went wrong. Please try again.' });
          }
        },
      });
  }

  changePassword(): void {
    if (this.password.invalid) {
      this.password.markAllAsTouched();
      return;
    }
    const v = this.password.getRawValue();
    this.changingPassword.set(true);
    this.passwordError.set(null);
    this.auth.changePassword(v.currentPassword, v.newPassword)
      .pipe(finalize(() => this.changingPassword.set(false)))
      .subscribe({
        // the server logged this account out everywhere, this browser included
        next: () => {
          this.dialogRef?.close();
          this.snackBar.open('Password changed. Please log in with your new password.', 'OK',
            { duration: 6000, panelClass: 'ft-snack-success' });
          void this.router.navigateByUrl('/login');
        },
        error: (error: unknown) => {
          if (!showFieldErrors(error, this.password)) {
            this.passwordError.set(isApiError(error) ? error.message : 'Something went wrong. Please try again.');
          }
        },
      });
  }
}
