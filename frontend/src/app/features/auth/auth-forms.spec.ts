import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ApiError } from '../../core/errors/api-error';
import { User } from '../../core/models/auth';
import { LoginComponent } from './login.component';
import { RegisterComponent } from './register.component';

function apiError(status: number, extra: Partial<ApiError> = {}): ApiError {
  return { status, message: 'from the server', fieldErrors: {}, problems: [], retryAfterSeconds: null, ...extra };
}

class FakeAuth {
  answer: Observable<User> = of({ firstName: 'Sara' } as User);
  calls: unknown[] = [];
  login(request: unknown) {
    this.calls.push(request);
    return this.answer;
  }
  register(request: unknown) {
    this.calls.push(request);
    return this.answer;
  }
}

function type(fixture: ComponentFixture<unknown>, name: string, value: string): void {
  const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`[formControlName="${name}"]`)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function submit(fixture: ComponentFixture<unknown>): void {
  (fixture.nativeElement as HTMLElement).querySelector('form')!.dispatchEvent(new Event('submit'));
  fixture.detectChanges();
}

function text(fixture: ComponentFixture<unknown>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('login and register forms', () => {
  let auth: FakeAuth;
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    auth = new FakeAuth();
    TestBed.configureTestingModule({
      imports: [LoginComponent, RegisterComponent],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  describe('LoginComponent', () => {
    function login(returnUrl?: string): ComponentFixture<LoginComponent> {
      const fixture = TestBed.createComponent(LoginComponent);
      if (returnUrl) {
        fixture.componentRef.setInput('returnUrl', returnUrl);
      }
      fixture.detectChanges();
      return fixture;
    }

    it('an empty form is not sent', () => {
      const fixture = login();
      submit(fixture);

      expect(auth.calls).toEqual([]);
      expect(text(fixture)).toContain('Enter your email.');
    });

    it('logging in goes back to the page the customer came from', () => {
      const fixture = login('/forge/recommend');
      type(fixture, 'email', 'sara.mansour@example.com');
      type(fixture, 'password', 'secret123');
      submit(fixture);

      expect(auth.calls).toEqual([{ email: 'sara.mansour@example.com', password: 'secret123' }]);
      expect(navigate).toHaveBeenCalledWith('/forge/recommend');
    });

    it('without a return page: home', () => {
      const fixture = login();
      type(fixture, 'email', 'a@example.com');
      type(fixture, 'password', 'x');
      submit(fixture);

      expect(navigate).toHaveBeenCalledWith('/');
    });

    it.each([
      [apiError(401), 'Email or password is incorrect.'],
      [apiError(423, { retryAfterSeconds: 840 }), 'Your account is locked, try again in 14 minutes.'],
      [apiError(429, { retryAfterSeconds: 42 }), 'Try again in 42 seconds.'],
      [apiError(0, { message: "Can't reach FutureTech right now." }), "Can't reach FutureTech right now."],
    ])('shows a clear message for status %#', (error, expected) => {
      auth.answer = throwError(() => error);
      const fixture = login();
      type(fixture, 'email', 'a@example.com');
      type(fixture, 'password', 'x');
      submit(fixture);

      expect((fixture.nativeElement as HTMLElement).querySelector('.form-error')?.textContent).toContain(expected);
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('RegisterComponent', () => {
    function register(): ComponentFixture<RegisterComponent> {
      const fixture = TestBed.createComponent(RegisterComponent);
      fixture.detectChanges();
      return fixture;
    }

    function fillIn(fixture: ComponentFixture<RegisterComponent>, password = 'secret123'): void {
      type(fixture, 'firstName', 'Rami');
      type(fixture, 'lastName', 'Nassar');
      type(fixture, 'email', 'rami@example.com');
      type(fixture, 'password', password);
      fixture.detectChanges();
    }

    it('ticks the password rules as they are met, like the backend checks them', () => {
      const fixture = register();
      type(fixture, 'password', 'abcdefgh');
      fixture.detectChanges();

      const rules = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.rules li'));
      expect(rules.map((r) => r.classList.contains('met'))).toEqual([true, true, false]);   // no digit yet
    });

    it('a password without a digit is not sent', () => {
      const fixture = register();
      fillIn(fixture, 'onlyletters');
      submit(fixture);

      expect(auth.calls).toEqual([]);
    });

    it('creates the account (an empty phone is sent as null) and goes on', () => {
      const fixture = register();
      fillIn(fixture);
      submit(fixture);

      expect(auth.calls).toEqual([{ firstName: 'Rami', lastName: 'Nassar', email: 'rami@example.com',
        phone: null, password: 'secret123' }]);
      expect(navigate).toHaveBeenCalledWith('/');
    });

    it('an email that already has an account: said under the field, with a link to log in', () => {
      auth.answer = throwError(() => apiError(409));
      const fixture = register();
      fillIn(fixture);
      submit(fixture);

      expect(text(fixture)).toContain('This email already has an account.');
      expect((fixture.nativeElement as HTMLElement).querySelector('mat-error a')?.getAttribute('href'))
        .toContain('/login');
    });

    it('the server\'s field errors appear next to their fields', () => {
      auth.answer = throwError(() => apiError(400, { fieldErrors: { password: 'is too common' } }));
      const fixture = register();
      fillIn(fixture);
      submit(fixture);

      expect(text(fixture)).toContain('is too common');
      expect((fixture.nativeElement as HTMLElement).querySelector('.form-error')).toBeNull();
    });
  });
});
