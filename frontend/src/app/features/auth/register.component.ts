import { Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { safeReturnUrl } from '../../core/auth/auth.guards';
import { AuthService } from '../../core/auth/auth.service';
import { isApiError } from '../../core/errors/api-error';
import { authErrorMessage, showFieldErrors } from './auth-errors';

// The same rules as the backend's @StrongPassword, so the form agrees with the server
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;
const HAS_LETTER = /[A-Za-z]/;
const HAS_DIGIT = /\d/;

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule,
    MatProgressSpinnerModule],
  templateUrl: './register.component.html',
  styleUrl: './auth-form.scss',
})
export class RegisterComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly returnUrl = input<string>();

  readonly form = new FormGroup({
    firstName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    lastName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(255)],
    }),
    phone: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(30)] }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(PASSWORD_MIN), Validators.maxLength(PASSWORD_MAX),
        Validators.pattern(HAS_LETTER), Validators.pattern(HAS_DIGIT)],
    }),
  });

  private readonly password = toSignal(this.form.controls.password.valueChanges, { initialValue: '' });
  /** The rules shown under the password field, ticked as they are met. */
  readonly rules = computed(() => {
    const value = this.password();
    return [
      { text: `At least ${PASSWORD_MIN} characters`, met: value.length >= PASSWORD_MIN },
      { text: 'At least one letter', met: HAS_LETTER.test(value) },
      { text: 'At least one digit', met: HAS_DIGIT.test(value) },
    ];
  });

  readonly hidePassword = signal(true);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    this.busy.set(true);
    this.error.set(null);
    this.auth.register({ ...value, phone: value.phone.trim() || null })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => void this.router.navigateByUrl(safeReturnUrl(this.returnUrl())),
        error: (error: unknown) => this.showError(error),
      });
  }

  private showError(error: unknown): void {
    if (isApiError(error) && error.status === 409) {
      // shown under the email field, with a link to log in instead
      this.form.controls.email.setErrors({ taken: true });
      this.form.controls.email.markAsTouched();
    } else if (!showFieldErrors(error, this.form)) {
      this.error.set(authErrorMessage(error));
    }
  }
}
