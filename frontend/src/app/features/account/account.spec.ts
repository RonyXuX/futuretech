import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { User } from '../../core/models/auth';
import { Warranty } from '../../core/models/account';
import { AccountOrdersComponent } from './account-orders.component';
import { AccountPointsComponent } from './account-points.component';
import { AccountProfileComponent } from './account-profile.component';
import { AccountWarrantiesComponent, sortWarranties } from './account-warranties.component';

const USER: User = { id: 4, email: 'sara@example.com', firstName: 'Sara', lastName: 'Mansour', phone: '+961 70 123 456',
  role: 'CUSTOMER', pointsBalance: 120 };

describe('My account tabs', () => {
  let backend: HttpTestingController;
  let auth: { user: ReturnType<typeof signal<User | null>>; updateProfile: ReturnType<typeof vi.fn>; changePassword: ReturnType<typeof vi.fn> };
  let close: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    close = vi.fn();
    auth = { user: signal<User | null>(USER), updateProfile: vi.fn(), changePassword: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: auth },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  function render<T>(component: Type<T>): ComponentFixture<T> {
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    return fixture;
  }

  function text(fixture: ComponentFixture<unknown>): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  describe('Orders', () => {
    it('lists the orders with date, item count, status and total, each linking to its page', () => {
      const fixture = render(AccountOrdersComponent);
      backend.expectOne('/api/orders').flush([
        { id: 41, status: 'PLACED', totalAmount: 651.99, itemCount: 3, createdAt: '2026-12-07T21:00:00' },
        { id: 12, status: 'CANCELLED', totalAmount: 89, itemCount: 1, createdAt: '2026-11-02T10:00:00' },
      ]);
      fixture.detectChanges();

      const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('.list li');
      expect(rows).toHaveLength(2);
      expect(rows[0].textContent).toContain('Order #41');
      expect(rows[0].textContent).toContain('3 items');
      expect(rows[0].textContent).toContain('Placed');
      expect(rows[0].textContent).toContain('$651.99');
      expect(rows[0].querySelector('a')?.getAttribute('href')).toBe('/orders/41');
      expect(rows[1].textContent).toContain('1 item');
      expect(rows[1].querySelector('.status')?.classList).toContain('off');
    });

    it('no orders yet: points to the shop', () => {
      const fixture = render(AccountOrdersComponent);
      backend.expectOne('/api/orders').flush([]);
      fixture.detectChanges();

      expect(text(fixture)).toContain("You haven't ordered anything yet.");
    });
  });

  describe('Warranties', () => {
    const w = (id: number, status: 'ACTIVE' | 'EXPIRED', daysLeft: number, expiryDate: string): Warranty => ({
      warrantyId: id, orderId: 7, productId: id, sku: `S${id}`, productName: `Part ${id}`, startDate: '2024-01-01',
      expiryDate, status, daysLeft,
    });

    it('sorts active ones first (ending soonest on top), then expired ones (most recent first)', () => {
      const sorted = sortWarranties([w(1, 'EXPIRED', 0, '2025-01-01'), w(2, 'ACTIVE', 300, '2027-10-01'),
        w(3, 'EXPIRED', 0, '2025-06-01'), w(4, 'ACTIVE', 12, '2026-12-20')]);
      expect(sorted.map((x) => x.warrantyId)).toEqual([4, 2, 3, 1]);
    });

    it('marks warranties ending within 30 days, and expired ones', () => {
      const fixture = render(AccountWarrantiesComponent);
      backend.expectOne('/api/me/warranties').flush([w(1, 'ACTIVE', 12, '2026-12-20'), w(2, 'ACTIVE', 300, '2027-10-01'),
        w(3, 'EXPIRED', 0, '2025-06-01')]);
      fixture.detectChanges();

      const badges = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.status')).map((b) => b.textContent?.trim());
      expect(badges).toEqual(['Ends soon · 12 days', 'Active · 300 days left', 'Expired']);
    });
  });

  describe('Points', () => {
    it('shows the balance and says where each change came from', () => {
      const fixture = render(AccountPointsComponent);
      backend.expectOne('/api/me/points').flush({ balance: 2514, available: 1863, pending: 651,
        nextAvailableAt: '2027-01-08T10:00:00', history: [
          { points: 651, reason: 'EARNED_PURCHASE', orderId: 41, createdAt: '2026-12-07T21:00:00', availableAt: null },
          { points: -500, reason: 'REDEEMED', orderId: 41, createdAt: '2026-12-07T21:00:00', availableAt: '2026-12-07T21:00:00' },
          { points: -89, reason: 'ORDER_CANCELLED', orderId: 12, createdAt: '2026-11-03T10:00:00', availableAt: '2026-11-03T10:00:00' },
          { points: 50, reason: 'ADMIN_ADJUSTMENT', orderId: null, createdAt: '2026-11-01T10:00:00', availableAt: '2026-11-01T10:00:00' },
        ] });
      fixture.detectChanges();

      const page = text(fixture);
      expect(page).toContain('1863 points to use');
      expect(page).toContain('651 pending');
      expect(page).toContain('Spent on order #41');
      // only the undelivered order's points are pending
      expect((fixture.nativeElement as HTMLElement).querySelectorAll('.tag')).toHaveLength(1);
      expect(page).toContain('Earned from order #41');
      expect(page).toContain('Order #12 cancelled');
      expect(page).toContain('Adjusted by the store');
      const amounts = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.amount')).map((a) => a.textContent?.trim());
      expect(amounts).toEqual(['+651', '-500', '-89', '+50']);
    });
  });

  describe('Profile', () => {
    it('fills in the account, saves trimmed details (empty phone = none) and says so', () => {
      auth.updateProfile.mockReturnValue(of(USER));
      const fixture = render(AccountProfileComponent);
      const c = fixture.componentInstance;
      expect(c.profile.getRawValue()).toEqual({ firstName: 'Sara', lastName: 'Mansour', phone: '+961 70 123 456' });
      expect(c.email).toBe('sara@example.com');

      c.profile.patchValue({ firstName: ' Sarah ', phone: '  ' });
      c.profile.markAsDirty();
      c.saveProfile();
      fixture.detectChanges();

      expect(auth.updateProfile).toHaveBeenCalledWith({ firstName: 'Sarah', lastName: 'Mansour', phone: null });
      expect(text(fixture)).toContain('Saved.');
    });

    it('wrong current password: shown on that field', () => {
      auth.changePassword.mockReturnValue(throwError(() => ({ status: 400, message: 'Some fields are invalid.',
        fieldErrors: { currentPassword: 'is incorrect' }, problems: [], retryAfterSeconds: null })));
      const fixture = render(AccountProfileComponent);
      const c = fixture.componentInstance;

      c.password.setValue({ currentPassword: 'wrong1234', newPassword: 'NewPass2026' });
      c.changePassword();
      fixture.detectChanges();

      expect(c.password.controls.currentPassword.hasError('server')).toBe(true);
      expect(text(fixture)).toContain('The current password is incorrect.');
      expect(close).not.toHaveBeenCalled();
    });

    it('a weak new password is refused before anything is sent', () => {
      const fixture = render(AccountProfileComponent);
      const c = fixture.componentInstance;

      c.password.setValue({ currentPassword: 'Demo@2026', newPassword: 'short' });
      c.changePassword();

      expect(auth.changePassword).not.toHaveBeenCalled();
    });

    it('password changed: closes the pop-up and goes to log in again', () => {
      auth.changePassword.mockReturnValue(of(undefined));
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      const fixture = render(AccountProfileComponent);
      const c = fixture.componentInstance;

      c.password.setValue({ currentPassword: 'Demo@2026', newPassword: 'NewPass2026' });
      c.changePassword();

      expect(auth.changePassword).toHaveBeenCalledWith('Demo@2026', 'NewPass2026');
      expect(close).toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith('/login');
    });
  });
});
