import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AccountService } from '../../core/api/account.service';
import { OrderService } from '../../core/api/order.service';
import { UsablePoints } from '../../core/models/account';
import { AuthService } from '../../core/auth/auth.service';
import { CartService } from '../../core/cart/cart.service';
import { isApiError } from '../../core/errors/api-error';
import { cardNumber, notExpired } from './card-checks';

// The backend's field names for the card -> this page's controls
const CARD_FIELDS: Record<string, 'number' | 'expiry' | 'cvc'> = { cardNumber: 'number', expiry: 'expiry', cvc: 'cvc' };

/** /checkout (logged-in): shipping details, a fake card, and "Place order". */
@Component({
  selector: 'app-checkout',
  imports: [CurrencyPipe, RouterLink, ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatButtonModule,
    MatIconModule, MatProgressSpinnerModule, MatCheckboxModule],
  templateUrl: './checkout.component.html',
  styleUrl: './checkout.component.scss',
})
export class CheckoutComponent {
  private readonly orderService = inject(OrderService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly accountService = inject(AccountService);
  readonly cart = inject(CartService);

  /** What the server says this order may use; null while loading or if it failed (the box is then hidden). */
  readonly usable = signal<UsablePoints | null>(null);
  readonly usePoints = signal(false);
  readonly pointsUsed = computed(() => (this.usePoints() ? this.usable()?.maxUsable ?? 0 : 0));
  readonly discount = computed(() => (this.usePoints() ? this.usable()?.maxDiscount ?? 0 : 0));
  readonly total = computed(() => this.cart.total() - this.discount());
  /** Points are earned only on what is paid, not on the part paid with points. */
  readonly points = computed(() => Math.floor(this.total()));

  constructor() {
    this.loadUsablePoints();
  }

  private loadUsablePoints(): void {
    if (this.cart.items().length === 0) {
      return;
    }
    this.accountService.getUsablePoints(this.cart.total()).subscribe({
      next: (usable) => this.usable.set(usable),
      error: () => this.usable.set(null),
    });
  }

  // Limits as in the backend's PlaceOrderRequest.Shipping
  readonly shipping = new FormGroup({
    fullName: new FormControl(this.defaultName(), { nonNullable: true, validators: [Validators.required, Validators.maxLength(200)] }),
    address: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(300)] }),
    city: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    phone: new FormControl(this.auth.user()?.phone ?? '', { nonNullable: true, validators: [Validators.required, Validators.maxLength(30)] }),
  });

  /**
   * FAKE payment (CLAUDE.md: no real payments). Only the format is checked: here, then again by the server,
   * which drops it straight after (never saved or logged). The name on the card is not sent at all.
   */
  readonly card = new FormGroup({
    number: new FormControl('', { nonNullable: true, validators: [Validators.required, cardNumber] }),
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
    // No prices: the server uses its own
    const card = this.card.getRawValue();
    const payment = { cardNumber: card.number.trim(), expiry: card.expiry.trim(), cvc: card.cvc.trim() };
    const pointsToUse = this.pointsUsed() > 0 ? this.pointsUsed() : undefined;
    this.orderService.placeOrder({ items, shipping: this.trimmed(), payment, pointsToUse })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (order) => {
          this.cart.clear();
          this.auth.reloadUser();   // the new balance shows in the top bar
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
    // the points changed meanwhile (spent in another tab, or the prices changed): ask again, let the customer decide
    const pointsError = error.fieldErrors['pointsToUse'];
    if (pointsError) {
      this.error.set('Your points could not be used: ' + pointsError + '. Please check and place the order again.');
      this.usePoints.set(false);
      this.loadUsablePoints();
      return;
    }
    // 400: field errors come back as "shipping.city" or "payment.cardNumber" -> show them next to the field
    let shown = false;
    for (const [field, message] of Object.entries(error.fieldErrors)) {
      const control = this.controlFor(field);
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

  private controlFor(field: string): AbstractControl | null {
    const [group, name] = field.split('.');
    if (group === 'shipping') {
      return this.shipping.get(name);
    }
    return group === 'payment' && Object.hasOwn(CARD_FIELDS, name) ? this.card.get(CARD_FIELDS[name]) : null;
  }
}
