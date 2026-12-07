import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { OrderService } from '../../core/api/order.service';
import { AuthService } from '../../core/auth/auth.service';
import { CartService } from '../../core/cart/cart.service';
import { isApiError } from '../../core/errors/api-error';

/** The demo card: filled in by "Use demo card", so nobody needs to type a real card number. */
export const DEMO_CARD = { number: '4242 4242 4242 4242', name: 'Demo Customer', expiry: '12/30', cvc: '123' };

/** MM/YY that hasn't passed yet (a card is valid until the end of its month). */
export function notExpired(control: AbstractControl): ValidationErrors | null {
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(control.value ?? '');
  if (!match) {
    return control.value ? { format: true } : null;
  }
  const now = new Date();
  const [month, year] = [Number(match[1]), 2000 + Number(match[2])];
  return year > now.getFullYear() || (year === now.getFullYear() && month >= now.getMonth() + 1) ? null : { expired: true };
}

/** /checkout (logged-in): shipping details, the demo card, and "Place order". */
@Component({
  selector: 'app-checkout',
  imports: [CurrencyPipe, RouterLink, ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatButtonModule,
    MatIconModule, MatProgressSpinnerModule],
  templateUrl: './checkout.component.html',
  styleUrl: './checkout.component.scss',
})
export class CheckoutComponent {
  private readonly orderService = inject(OrderService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly cart = inject(CartService);

  readonly points = computed(() => Math.floor(this.cart.total()));

  // Limits as in the backend's PlaceOrderRequest.Shipping
  readonly shipping = new FormGroup({
    fullName: new FormControl(this.defaultName(), { nonNullable: true, validators: [Validators.required, Validators.maxLength(200)] }),
    address: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(300)] }),
    city: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    phone: new FormControl(this.auth.user()?.phone ?? '', { nonNullable: true, validators: [Validators.required, Validators.maxLength(30)] }),
  });

  /**
   * FAKE payment (CLAUDE.md: no real payments). Checked for format only so the page feels real;
   * never put in the order request, never sent anywhere, never saved.
   */
  readonly card = new FormGroup({
    number: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^(\d{4} ?){3}\d{4}$/)] }),
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    expiry: new FormControl('', { nonNullable: true, validators: [Validators.required, notExpired] }),
    cvc: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^\d{3,4}$/)] }),
  });

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** 409 from the server: the items that can't be ordered (sold out, not enough stock, no longer sold). */
  readonly problems = signal<string[]>([]);

  private defaultName(): string {
    const user = this.auth.user();
    return user ? `${user.firstName} ${user.lastName}` : '';
  }

  useDemoCard(): void {
    this.card.setValue(DEMO_CARD);
  }

  placeOrder(): void {
    if (this.shipping.invalid || this.card.invalid) {
      this.shipping.markAllAsTouched();
      this.card.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.problems.set([]);
    const items = this.cart.items().map((i) => ({ productId: i.productId, quantity: i.quantity }));
    // Only the items and the shipping address: no prices (the server uses its own) and no card details
    this.orderService.placeOrder({ items, shipping: this.trimmed() })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (order) => {
          this.cart.clear();
          this.auth.reloadUser();   // the new points show in the top bar
          void this.router.navigate(['/orders', order.id], { queryParams: { placed: true }, replaceUrl: true });
        },
        error: (error: unknown) => this.showError(error),
      });
  }

  private trimmed() {
    const s = this.shipping.getRawValue();
    return { fullName: s.fullName.trim(), address: s.address.trim(), city: s.city.trim(), phone: s.phone.trim() };
  }

  private showError(error: unknown): void {
    if (!isApiError(error)) {
      this.error.set('Something went wrong. Please try again.');
      return;
    }
    if (error.status === 409) {
      this.error.set(error.message);
      this.problems.set(error.problems);
      return;
    }
    // 400: field errors come back as "shipping.city" -> show them next to the field
    let shown = false;
    for (const [field, message] of Object.entries(error.fieldErrors)) {
      const control = this.shipping.get(field.replace(/^shipping\./, ''));
      if (control) {
        control.setErrors({ server: message });
        control.markAsTouched();
        shown = true;
      }
    }
    if (!shown) {
      this.error.set(error.message);
    }
  }
}
