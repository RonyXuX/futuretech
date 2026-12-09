import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { StaffMember } from '../../core/models/admin';
import { Role } from '../../core/models/auth';
import { actAs } from '../../testing/act-as';
import { AdminLayoutComponent } from './admin-layout.component';
import { AdminStaffComponent } from './admin-staff.component';

const NOUR: StaffMember = {
  id: 8, email: 'nour@futuretech.com', firstName: 'Nour', lastName: 'Saad', enabled: true, createdAt: '2026-12-08T12:00:00',
};

function setUp(role: Role = 'ADMIN'): HttpTestingController {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
  });
  actAs(TestBed.inject(AuthService), role);
  return TestBed.inject(HttpTestingController);
}

function el(fixture: ComponentFixture<unknown>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

describe('AdminLayoutComponent tabs', () => {
  function tabs(role: Role): string[] {
    setUp(role);
    const fixture = TestBed.createComponent(AdminLayoutComponent);
    fixture.detectChanges();
    return Array.from(el(fixture).querySelectorAll('nav.tabs a')).map((a) => a.textContent!.replace(/\s+/g, ' ').trim());
  }

  it('the admin has the Reports and Staff tabs', () => {
    expect(tabs('ADMIN')).toEqual(['dashboard Overview', 'receipt_long Orders', 'group Customers', 'inventory_2 Products',
      'analytics Reports', 'badge Staff']);
  });

  it('staff do not', () => {
    expect(tabs('STAFF')).toEqual(['dashboard Overview', 'receipt_long Orders', 'group Customers', 'inventory_2 Products']);
  });
});

describe('AdminStaffComponent (/admin/staff)', () => {
  let backend: HttpTestingController;
  let fixture: ComponentFixture<AdminStaffComponent>;

  beforeEach(() => {
    backend = setUp();
    fixture = TestBed.createComponent(AdminStaffComponent);
    fixture.detectChanges();
  });

  function load(list: StaffMember[]): void {
    backend.expectOne('/api/admin/staff').flush(list);
    fixture.detectChanges();
  }

  function fill(email = 'rami@futuretech.com', password = 'Welcome2026'): void {
    fixture.componentInstance.form.setValue({ firstName: ' Rami ', lastName: 'Aoun', email, password });
    fixture.detectChanges();
  }

  function submit(): void {
    el(fixture).querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    fixture.detectChanges();
  }

  it('lists the staff accounts with their state', () => {
    load([NOUR, { ...NOUR, id: 9, firstName: 'Maya', enabled: false }]);
    const rows = el(fixture).querySelectorAll('ul.staff li');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Nour Saad');
    expect(rows[0].textContent).toContain('Disable');
    expect(rows[1].classList).toContain('off');
    expect(rows[1].textContent).toContain('Enable');
  });

  it('the password rules are ticked as the admin types', () => {
    load([]);
    fixture.componentInstance.form.controls.password.setValue('abc');
    fixture.detectChanges();
    const met = Array.from(el(fixture).querySelectorAll('.rules li.met')).map((li) => li.textContent!.trim());
    expect(met).toEqual([expect.stringContaining('one letter')]);
  });

  it('creates an account (names trimmed), puts it on top of the list and empties the form', () => {
    load([NOUR]);
    fill();
    submit();

    const call = backend.expectOne('/api/admin/staff');
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toEqual({ firstName: 'Rami', lastName: 'Aoun', email: 'rami@futuretech.com', password: 'Welcome2026' });
    call.flush({ ...NOUR, id: 10, firstName: 'Rami', lastName: 'Aoun', email: 'rami@futuretech.com' });
    fixture.detectChanges();

    expect(el(fixture).querySelector('ul.staff li')?.textContent).toContain('Rami Aoun');
    expect(fixture.componentInstance.form.controls.email.value).toBe('');
  });

  it('nothing is sent while the password breaks the rules', () => {
    load([]);
    fill('rami@futuretech.com', 'short');
    submit();
    backend.expectNone('/api/admin/staff');
  });

  it('an email that already has an account (409) is shown on the email field', () => {
    load([]);
    fill('lina.haddad@example.com');
    submit();
    backend.expectOne('/api/admin/staff').flush(
      { status: 409, detail: 'An account with this email already exists.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(el(fixture).textContent).toContain('An account with this email already exists.');
    expect(fixture.componentInstance.form.controls.email.hasError('server')).toBe(true);
  });

  it('Disable asks first; saying no sends nothing, yes disables', () => {
    load([NOUR]);
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open')
      .mockReturnValueOnce({ afterClosed: () => of(false) } as never)
      .mockReturnValueOnce({ afterClosed: () => of(true) } as never);
    const disable = () => el(fixture).querySelector<HTMLButtonElement>('ul.staff button')!.click();

    disable();
    backend.expectNone('/api/admin/staff/8/enabled');

    disable();
    const call = backend.expectOne('/api/admin/staff/8/enabled');
    expect(call.request.body).toEqual({ enabled: false });
    call.flush({ ...NOUR, enabled: false });
    fixture.detectChanges();

    expect(open).toHaveBeenCalledTimes(2);
    expect(el(fixture).querySelector('ul.staff li')?.textContent).toContain('Disabled');
  });

  it('Enable needs no confirmation', () => {
    load([{ ...NOUR, enabled: false }]);
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
    el(fixture).querySelector<HTMLButtonElement>('ul.staff button')!.click();

    backend.expectOne('/api/admin/staff/8/enabled').flush(NOUR);
    fixture.detectChanges();
    expect(open).not.toHaveBeenCalled();
    expect(el(fixture).querySelector('ul.staff li')?.textContent).toContain('Active');
  });
});
