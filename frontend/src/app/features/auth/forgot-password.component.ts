import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { authErrorMessage } from './auth-errors';

@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule,
    MatProgressSpinnerModule],
  templateUrl: './forgot-password.component.html',
  styleUrl: './auth-form.scss',
})
export class ForgotPasswordComponent {
  private readonly auth = inject(AuthService);

  readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(255)],
    }),
  });
  readonly email = this.form.controls.email;

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** The address the link was sent to; set = show the "check your inbox" message. */
  readonly sentTo = signal<string | null>(null);

  submit(): void {
    if (this.email.invalid) {
      this.email.markAsTouched();
      return;
    }
    const email = this.email.value.trim();
    this.busy.set(true);
    this.error.set(null);
    this.auth.forgotPassword(email)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => this.sentTo.set(email),
        error: (error: unknown) => this.error.set(authErrorMessage(error)),
      });
  }
}
