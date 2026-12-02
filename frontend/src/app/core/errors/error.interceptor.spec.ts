import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from './api-error';
import { errorInterceptor, SHOW_ERRORS_MYSELF } from './error.interceptor';
import { NotifyService } from './notify.service';

describe('errorInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let shown: string[];

  beforeEach(() => {
    shown = [];
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: NotifyService, useValue: { error: (m: string) => shown.push(m), success: () => undefined } },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('shows the message and hands the page an ApiError', () => {
    let received: ApiError | undefined;
    http.get('/api/orders/99').subscribe({ error: (e: ApiError) => (received = e) });

    backend.expectOne('/api/orders/99').flush({ detail: 'Order 99 not found' }, { status: 404, statusText: 'Not Found' });

    expect(shown).toEqual(['Order 99 not found']);
    expect(received?.status).toBe(404);
    expect(received?.message).toBe('Order 99 not found');
  });

  it('stays quiet when the page shows the error itself', () => {
    let received: ApiError | undefined;
    const context = new HttpContext().set(SHOW_ERRORS_MYSELF, true);
    http.post('/api/auth/register', {}, { context }).subscribe({ error: (e: ApiError) => (received = e) });

    backend.expectOne('/api/auth/register').flush(
      { detail: 'Some fields are invalid.', errors: { email: 'is already used' } },
      { status: 400, statusText: 'Bad Request' });

    expect(shown).toEqual([]);
    expect(received?.fieldErrors['email']).toBe('is already used');
  });

  it('lets successful answers through untouched', () => {
    let body: unknown;
    http.get('/api/health').subscribe((b) => (body = b));

    backend.expectOne('/api/health').flush({ status: 'UP' });

    expect(body).toEqual({ status: 'UP' });
    expect(shown).toEqual([]);
  });
});
