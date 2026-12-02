import { Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { isApiError } from '../../core/errors/api-error';
import { authErrorMessage } from './auth-errors';
import { passwordRules, passwordValidators } from './password-rules';

/** Opened from the emailed link: /reset-password?token=... */
@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule,
    MatProgressSpinnerModule],
  templateUrl: './reset-password.component.html',
  styleUrl: './auth-form.scss',
})
export class ResetPasswordComponent {
  private readonly auth = inject(AuthService);

  readonly token = input<string>();

  readonly form = new FormGroup({
    password: new FormControl('', { nonNullable: true, validators: passwordValidators }),
  });
  readonly password = this.form.controls.password;
  private readonly typed = toSignal(this.password.valueChanges, { initialValue: '' });
  readonly rules = computed(() => passwordRules(this.typed()));

  readonly hidePassword = signal(true);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** The link itself is bad (unknown, used or expired): asking for a new one is the only way on. */
  readonly linkInvalid = signal(false);
  readonly done = signal(false);

  submit(): void {
    const token = this.token();
    if (!token || this.password.invalid) {
      this.password.markAsTouched();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.auth.resetPassword(token, this.password.value)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => this.done.set(true),
        error: (error: unknown) => this.showError(error),
      });
  }

  private showError(error: unknown): void {
    if (isApiError(error) && error.fieldErrors['token']) {
      this.linkInvalid.set(true);
    } else if (isApiError(error) && error.fieldErrors['newPassword']) {
      this.password.setErrors({ server: error.fieldErrors['newPassword'] });
      this.password.markAsTouched();
    } else {
      this.error.set(authErrorMessage(error));
    }
  }
}
