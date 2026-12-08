import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { errorInterceptor } from '../errors/error.interceptor';
import { NotifyService } from '../errors/notify.service';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { authResponse } from '../../testing/auth-fixtures';

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let auth: AuthService;
  let popups: string[];

  beforeEach(() => {
    popups = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        // the same order as app.config.ts
        provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
        provideHttpClientTesting(),
        { provide: NotifyService, useValue: { error: (m: string) => popups.push(m), success: () => undefined } },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => backend.verify());

  function logIn(token: string): void {
    auth.login({ email: 'sara.mansour@example.com', password: 'secret123' }).subscribe();
    backend.expectOne('/api/auth/login').flush(authResponse(token));
  }

  function expired(url: string): void {
    backend.expectOne((r) => r.url === url && r.headers.get('Authorization') === 'Bearer old')
      .flush({ detail: 'expired' }, { status: 401, statusText: 'Unauthorized' });
  }

  it('sends the token with API calls', () => {
    logIn('abc');
    http.get('/api/orders').subscribe();

    const call = backend.expectOne('/api/orders');
    expect(call.request.headers.get('Authorization')).toBe('Bearer abc');
    call.flush([]);
  });

  it('a guest sends no token', () => {
    http.get('/api/products').subscribe();

    const call = backend.expectOne('/api/products');
    expect(call.request.headers.has('Authorization')).toBe(false);
    call.flush({});
  });

  it('an expired token is renewed and the same request sent again, without the customer noticing', () => {
    logIn('old');
    let orders: unknown;
    http.get('/api/orders').subscribe((o) => (orders = o));

    expired('/api/orders');
    backend.expectOne('/api/auth/refresh').flush(authResponse('new'));
    const retry = backend.expectOne((r) => r.url === '/api/orders' && r.headers.get('Authorization') === 'Bearer new');
    retry.flush([{ id: 1 }]);

    expect(orders).toEqual([{ id: 1 }]);
    expect(popups).toEqual([]);
  });

  it('three requests expiring together cause only ONE refresh (no false "stolen token" logout)', () => {
    logIn('old');
    const done: string[] = [];
    for (const url of ['/api/orders', '/api/me', '/api/builds']) {
      http.get(url).subscribe(() => done.push(url));
    }

    expired('/api/orders');
    expired('/api/me');
    expired('/api/builds');
    backend.expectOne('/api/auth/refresh').flush(authResponse('new'));   // fails if refresh ran 3 times
    for (const url of ['/api/orders', '/api/me', '/api/builds']) {
      backend.expectOne((r) => r.url === url && r.headers.get('Authorization') === 'Bearer new').flush({});
    }

    expect(done).toHaveLength(3);
  });

  it('a 401 arriving after the token was already renewed is retried with the new token, no second refresh', () => {
    logIn('old');
    const done: string[] = [];
    http.get('/api/orders').subscribe(() => done.push('orders'));
    http.get('/api/me').subscribe(() => done.push('me'));

    expired('/api/orders');
    backend.expectOne('/api/auth/refresh').flush(authResponse('new'));
    backend.expectOne((r) => r.url === '/api/orders' && r.headers.get('Authorization') === 'Bearer new').flush({});
    expired('/api/me');   // its 401 comes back only now, after the refresh finished
    backend.expectNone('/api/auth/refresh');
    backend.expectOne((r) => r.url === '/api/me' && r.headers.get('Authorization') === 'Bearer new').flush({});

    expect(done).toEqual(['orders', 'me']);
  });

  it('when the session can\'t be renewed: logged out and sent to log in, coming back afterwards', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    logIn('old');
    let failed = false;
    http.get('/api/orders').subscribe({ error: () => (failed = true) });

    expired('/api/orders');
    backend.expectOne('/api/auth/refresh').flush({ detail: 'expired' }, { status: 401, statusText: 'x' });

    expect(failed).toBe(true);
    expect(auth.isLoggedIn()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login'], expect.objectContaining({ queryParams: expect.any(Object) }));
  });

  it('a 401 from login itself is a wrong password, not an expired token: no refresh', () => {
    auth.login({ email: 'sara.mansour@example.com', password: 'wrong' }).subscribe({ error: () => undefined });

    backend.expectOne('/api/auth/login').flush({ detail: 'Invalid email or password' }, { status: 401, statusText: 'x' });

    backend.expectNone('/api/auth/refresh');
  });

  it('a guest calling a members-only API gets the normal "please log in" message, no refresh', () => {
    http.get('/api/orders').subscribe({ error: () => undefined });

    backend.expectOne('/api/orders').flush({}, { status: 401, statusText: 'Unauthorized' });

    backend.expectNone('/api/auth/refresh');
    expect(popups).toEqual(['Please log in to continue.']);
  });
});
