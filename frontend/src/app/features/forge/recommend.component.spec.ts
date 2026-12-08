import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { CartService } from '../../core/cart/cart.service';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { PartInfo, RecommendationResponse } from '../../core/models/forge';
import { memoryStorage } from '../../testing/memory-storage';
import { BuildDraftService } from './build-draft.service';
import { RecommendComponent } from './recommend.component';

const GPU_OLD: PartInfo = { productId: 21, name: 'RTX 5080', productType: 'GPU', price: 999, performanceScore: 92 };
const GPU_NEW: PartInfo = { productId: 22, name: 'RTX 5070 Ti', productType: 'GPU', price: 749, performanceScore: 86 };

function answer(overrides: Partial<RecommendationResponse> = {}): RecommendationResponse {
  return {
    build: { name: 'Night Forge', summary: 'A 1440p gaming PC.', report: {
      compatible: true, complete: true, errors: [], warnings: [], missingParts: [], estimatedWattage: 520, totalPrice: 1449,
    }, items: [
      { productId: 3, sku: 'S3', name: 'Ryzen 7 9800X3D', productType: 'CPU', quantity: 1, unitPrice: 450, lineTotal: 450 },
      { productId: 21, sku: 'S21', name: 'RTX 5080', productType: 'GPU', quantity: 1, unitPrice: 999, lineTotal: 999 },
    ] },
    tradeOffs: [{ kind: 'SAVE', replace: GPU_OLD, with: GPU_NEW, quantity: 1, priceChange: -250, scoreChange: -6,
      reason: 'Nearly as fast.' }],
    tradeOffSource: 'AI',
    retried: false,
    withinBudget: true,
    message: null,
    buildSource: 'AI',
    ...overrides,
  };
}

describe('RecommendComponent (/forge, ask ForgeAI for a build)', () => {
  let fixture: ComponentFixture<RecommendComponent>;
  let backend: HttpTestingController;
  const loggedIn = signal(true);

  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    loggedIn.set(true);
    TestBed.configureTestingModule({
      imports: [RecommendComponent],
      providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting(),
        { provide: AuthService, useValue: { isLoggedIn: loggedIn, user: signal(null) } }],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RecommendComponent);
    fixture.detectChanges();
  });

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function button(text: string): HTMLButtonElement {
    return Array.from(page().querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes(text))!;
  }

  function askFor(budget: number, preferences = ''): void {
    fixture.componentInstance.form.setValue({ budget, useCase: null, preferences });
    button('Gaming').click();
    button('Forge my PC').click();
    fixture.detectChanges();
  }

  it('shows the privacy note under the wishes box', () => {
    expect(page().querySelector('.privacy')?.textContent)
      .toContain("Sent to Google Gemini to suggest a build. Don't include personal details.");
  });

  it('needs a budget and a use case before asking', () => {
    button('Forge my PC').click();
    fixture.detectChanges();

    backend.expectNone('/api/forge/recommend');
    expect(page().textContent).toContain('Enter a budget between $1 and $20,000.');
    expect(page().textContent).toContain('Pick what the PC is for.');
  });

  it('sends budget, use case and the trimmed wishes, waits, then shows the checked build and its trade-offs', () => {
    askFor(1500, '  quiet, white case ');
    const call = backend.expectOne('/api/forge/recommend');
    expect(call.request.body).toEqual({ budget: 1500, useCase: 'GAMING', preferences: 'quiet, white case' });
    expect(page().querySelector('.thinking')?.textContent).toContain('about a minute');
    expect(button('Forge my PC').disabled).toBe(true);

    call.flush(answer());
    fixture.detectChanges();

    expect(page().querySelector('h2')?.textContent).toContain('Night Forge');
    expect(page().querySelector('.total')?.textContent).toContain('$1,449.00');
    expect(page().querySelectorAll('.parts li')).toHaveLength(2);
    expect(page().querySelector('.checked')?.textContent).toContain('checked by our compatibility rules');
    expect(page().querySelector('app-swap-list')?.textContent).toContain('Nearly as fast.');
    expect(page().textContent).toContain('Suggested by ForgeAI');
  });

  it('empty wishes are left out', () => {
    askFor(900);
    expect(backend.expectOne('/api/forge/recommend').request.body).toEqual({ budget: 900, useCase: 'GAMING' });
  });

  it('"Apply" swaps the part in the shown build, updates the total and clears the other trade-offs', () => {
    askFor(1500);
    backend.expectOne('/api/forge/recommend').flush(answer());
    fixture.detectChanges();

    page().querySelector<HTMLButtonElement>('app-swap-list button')!.click();
    fixture.detectChanges();

    expect(page().querySelector('.parts')?.textContent).toContain('RTX 5070 Ti');
    expect(page().querySelector('.total')?.textContent).toContain('$1,199.00');
    expect(page().querySelector('app-swap-list')).toBeNull();
    expect(page().querySelector('.done')?.textContent).toContain('Applied');
  });

  it('over budget: says how much more the closest build costs', () => {
    askFor(300);
    backend.expectOne('/api/forge/recommend').flush(answer({ withinBudget: false,
      message: 'No compatible PC fits $300. The closest costs $896.92 ($596.92 more).' }));
    fixture.detectChanges();

    expect(page().querySelector('.over-budget')?.textContent).toContain('$596.92 more');
  });

  it('a build from the rule engine (AI unavailable) says so; an AI build does not', () => {
    askFor(1500);
    backend.expectOne('/api/forge/recommend').flush(answer());
    fixture.detectChanges();
    expect(page().querySelector('.rule-built')).toBeNull();

    askFor(1500);
    backend.expectOne('/api/forge/recommend').flush(answer({ buildSource: 'RULES', tradeOffSource: 'RULES' }));
    fixture.detectChanges();
    expect(page().querySelector('.rule-built')?.textContent).toContain('rule engine picked these parts');
    expect(page().querySelector('.checked')?.textContent).toContain('Compatible and complete');
  });

  it('"Open in builder" copies the parts into an empty builder and goes there', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    askFor(1500);
    backend.expectOne('/api/forge/recommend').flush(answer());
    fixture.detectChanges();

    button('Open in builder').click();

    expect(TestBed.inject(BuildDraftService).items()).toEqual([{ productId: 3, quantity: 1 }, { productId: 21, quantity: 1 }]);
    expect(navigate).toHaveBeenCalledWith('/build');
  });

  it('"Open in builder" with unsaved parts in the builder asks first, and keeps them on "no"', () => {
    const draft = TestBed.inject(BuildDraftService);
    draft.choose({ productId: 8, name: 'Board', brand: 'MSI', productType: 'MOTHERBOARD', imageUrl: null, price: 189 });
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(false) } as never);
    askFor(1500);
    backend.expectOne('/api/forge/recommend').flush(answer());
    fixture.detectChanges();

    button('Open in builder').click();

    expect(draft.items()).toEqual([{ productId: 8, quantity: 1 }]);
  });

  it('"Add all to cart" adds every part', () => {
    askFor(1500);
    backend.expectOne('/api/forge/recommend').flush(answer());
    fixture.detectChanges();

    button('Add all to cart').click();

    expect(TestBed.inject(CartService).items().map((i) => i.productId)).toEqual([3, 21]);
  });

  it('"Save build" opens the save pop-up with the AI name and use case, as a ForgeAI build', () => {
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(undefined) } as never);
    askFor(1500);
    backend.expectOne('/api/forge/recommend').flush(answer());
    fixture.detectChanges();

    button('Save build').click();

    expect(open.mock.calls[0][1]?.data).toEqual(expect.objectContaining({ opened: null, shareable: true,
      suggested: { name: 'Night Forge', useCase: 'GAMING', source: 'AI' } }));
  });

  it('the hourly limit (429) and an unavailable AI (503) get clear messages', () => {
    askFor(1500);
    backend.expectOne('/api/forge/recommend').flush({ status: 429, detail: 'Too many' },
      { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '1200' } });
    fixture.detectChanges();
    expect(page().querySelector('.problem')?.textContent).toContain('Try again in 20 min');

    button('Forge my PC').click();
    backend.expectOne('/api/forge/recommend').flush({ status: 503, detail: 'x' }, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(page().querySelector('.problem')?.textContent).toContain('ForgeAI is unavailable right now');
  });

  it('guests see "Log in to ask ForgeAI" (back here after) and a link to build it themselves', () => {
    loggedIn.set(false);
    fixture.detectChanges();

    const login = page().querySelector<HTMLAnchorElement>('a.go')!;
    expect(login.textContent).toContain('Log in to ask ForgeAI');
    expect(login.getAttribute('href')).toBe('/login?returnUrl=%2Fforge');
    expect(button('Forge my PC')).toBeUndefined();
  });

  it('the last answer and question are still there after leaving the page and coming back', () => {
    askFor(1500, 'quiet');
    backend.expectOne('/api/forge/recommend').flush(answer());
    fixture.destroy();

    fixture = TestBed.createComponent(RecommendComponent);
    fixture.detectChanges();

    expect(page().querySelector('h2')?.textContent).toContain('Night Forge');
    expect(fixture.componentInstance.form.getRawValue()).toEqual({ budget: 1500, useCase: 'GAMING', preferences: '' });
  });

  function pressEnter(shiftKey = false): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: 'Enter', shiftKey, cancelable: true });
    page().querySelector('textarea')!.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  it('Enter in the wishes box sends (no new line) and empties the box', () => {
    fixture.componentInstance.form.setValue({ budget: 1500, useCase: 'GAMING', preferences: 'quiet' });
    const event = pressEnter();

    expect(event.defaultPrevented).toBe(true);
    expect(backend.expectOne('/api/forge/recommend').request.body.preferences).toBe('quiet');
    expect(fixture.componentInstance.form.controls.preferences.value).toBe('');
  });

  it('Shift+Enter makes a new line and sends nothing; Enter while waiting sends nothing more', () => {
    fixture.componentInstance.form.setValue({ budget: 1500, useCase: 'GAMING', preferences: 'quiet' });
    expect(pressEnter(true).defaultPrevented).toBe(false);
    backend.expectNone('/api/forge/recommend');

    pressEnter();
    pressEnter();
    backend.expectOne('/api/forge/recommend');   // only one request
  });

  it('if sending fails, the wishes come back so they can be sent again', () => {
    fixture.componentInstance.form.setValue({ budget: 1500, useCase: 'GAMING', preferences: 'quiet' });
    pressEnter();
    backend.expectOne('/api/forge/recommend').flush({ status: 503, detail: 'x' }, { status: 503, statusText: 'Unavailable' });

    expect(fixture.componentInstance.form.controls.preferences.value).toBe('quiet');
  });

  it('guests: Enter sends nothing (they log in first)', () => {
    loggedIn.set(false);
    fixture.componentInstance.form.setValue({ budget: 1500, useCase: 'GAMING', preferences: 'quiet' });
    pressEnter();
    backend.expectNone('/api/forge/recommend');
  });

  function quota(remaining: number, resetsInSeconds: number | null = 1800): void {
    backend.expectOne('/api/forge/quota').flush({ limit: 10, remaining, resetsInSeconds });
    fixture.detectChanges();
  }

  it('shows how many ForgeAI requests are left, and counts again after each request', () => {
    quota(7);
    expect(page().querySelector('.quota')?.textContent).toContain('7 of 10 ForgeAI requests left this hour.');

    askFor(1500);
    backend.expectOne('/api/forge/recommend').flush(answer());
    quota(6);
    expect(page().querySelector('.quota')?.textContent).toContain('6 of 10');
  });

  it('none left: says when new ones come, and Forge my PC (and Enter) send nothing', () => {
    quota(0, 1500);

    expect(page().querySelector('.quota')?.textContent).toContain('No ForgeAI requests left this hour. New ones in 25 min.');
    expect(button('Forge my PC').disabled).toBe(true);
    fixture.componentInstance.form.setValue({ budget: 1500, useCase: 'GAMING', preferences: '' });
    fixture.componentInstance.ask();
    backend.expectNone('/api/forge/recommend');
  });

  it('guests: no count is asked for or shown', () => {
    TestBed.resetTestingModule();
    loggedIn.set(false);
    TestBed.configureTestingModule({
      imports: [RecommendComponent],
      providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting(),
        { provide: AuthService, useValue: { isLoggedIn: loggedIn, user: signal(null) } }],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RecommendComponent);
    fixture.detectChanges();

    backend.expectNone('/api/forge/quota');
    expect(page().querySelector('.quota')).toBeNull();
  });
});
