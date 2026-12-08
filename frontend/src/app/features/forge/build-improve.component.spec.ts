import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { PartInfo } from '../../core/models/forge';
import { memoryStorage } from '../../testing/memory-storage';
import { BuildDraftService } from './build-draft.service';
import { BuildImproveComponent } from './build-improve.component';

const GPU_OLD: PartInfo = { productId: 21, name: 'RTX 5080', productType: 'GPU', price: 999, performanceScore: 92 };
const GPU_NEW: PartInfo = { productId: 22, name: 'RTX 5070 Ti', productType: 'GPU', price: 749, performanceScore: 86 };
const PSU_OLD: PartInfo = { productId: 40, name: 'PSU 1000W', productType: 'PSU', price: 189, performanceScore: 70 };
const PSU_NEW: PartInfo = { productId: 41, name: 'PSU 850W', productType: 'PSU', price: 129, performanceScore: 70 };

describe('BuildImproveComponent (Optimize and Ask ForgeAI)', () => {
  let fixture: ComponentFixture<BuildImproveComponent>;
  let backend: HttpTestingController;
  let draft: BuildDraftService;
  const loggedIn = signal(true);

  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    loggedIn.set(true);
    TestBed.configureTestingModule({
      imports: [BuildImproveComponent],
      providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting(),
        { provide: AuthService, useValue: { isLoggedIn: loggedIn, user: signal(null) } }],
    });
    backend = TestBed.inject(HttpTestingController);
    draft = TestBed.inject(BuildDraftService);
    draft.choose({ productId: 21, name: 'RTX 5080', brand: 'NVIDIA', productType: 'GPU', imageUrl: null, price: 999 });
    draft.choose({ productId: 40, name: 'PSU 1000W', brand: 'Corsair', productType: 'PSU', imageUrl: null, price: 189 });
    fixture = TestBed.createComponent(BuildImproveComponent);
    fixture.detectChanges();
  });

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function button(text: string): HTMLButtonElement {
    return Array.from(page().querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes(text))!;
  }

  it('Optimize sends the parts with the chosen use case and lists the swaps', () => {
    fixture.componentInstance.form.setValue({ useCase: 'GAMING', budget: null });
    button('Optimize').click();

    const call = backend.expectOne('/api/forge/optimize');
    expect(call.request.body).toEqual({ items: [{ productId: 21, quantity: 1 }, { productId: 40, quantity: 1 }], useCase: 'GAMING' });
    call.flush({ currentTotal: 1188, suggestions: [
      { kind: 'SAME_PERFORMANCE', replace: PSU_OLD, with: PSU_NEW, quantity: 1, saving: 60, scoreChange: 0, reason: '850 W is plenty.' },
    ], optimized: { saving: 60, items: [], report: {} } });
    fixture.detectChanges();

    const swap = page().querySelector('.swaps li')!.textContent!;
    expect(swap).toContain('Same performance');
    expect(swap).toContain('Save $60.00');
    expect(swap).toContain('PSU 1000W');
    expect(swap).toContain('PSU 850W');
    expect(swap).toContain('850 W is plenty.');
    expect(page().querySelector('.apply-all')?.textContent).toContain('save $60.00');
  });

  it('"Apply" swaps the part in the build and clears the old suggestions', () => {
    button('Optimize').click();
    backend.expectOne('/api/forge/optimize').flush({ currentTotal: 1188, suggestions: [
      { kind: 'SMALL_CUT', replace: GPU_OLD, with: GPU_NEW, quantity: 1, saving: 250, scoreChange: -6, reason: 'Nearly as fast.' },
    ], optimized: null });
    fixture.detectChanges();

    page().querySelector<HTMLButtonElement>('.swaps button')!.click();
    TestBed.tick();
    fixture.detectChanges();

    expect(draft.items()).toEqual([{ productId: 22, quantity: 1 }, { productId: 40, quantity: 1 }]);
    expect(page().querySelector('.swaps')).toBeNull();
    expect(page().querySelector('.done')?.textContent).toContain('Applied');
  });

  it('Ask ForgeAI shows the AI trade-offs and where they came from', () => {
    fixture.componentInstance.form.setValue({ useCase: '', budget: 1500 });
    button('Ask ForgeAI').click();

    const call = backend.expectOne('/api/forge/advise');
    expect(call.request.body).toEqual({ items: [{ productId: 21, quantity: 1 }, { productId: 40, quantity: 1 }], budget: 1500 });
    call.flush({ currentTotal: 1188, report: {}, source: 'AI_AND_RULES', tradeOffs: [
      { kind: 'UPGRADE', replace: PSU_OLD, with: PSU_NEW, quantity: 1, priceChange: 40, scoreChange: 9, reason: 'Quieter.' },
    ] });
    fixture.detectChanges();

    expect(page().querySelector('.swaps li')?.textContent).toContain('+$40.00');
    expect(page().querySelector('.swaps li')?.classList).toContain('upgrade');
    expect(page().textContent).toContain('topped up by our optimizer');
  });

  it('the hourly AI limit (429) says when to try again', () => {
    button('Ask ForgeAI').click();
    backend.expectOne('/api/forge/advise').flush({ status: 429, detail: 'Too many requests' },
      { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '600' } });
    fixture.detectChanges();

    expect(page().querySelector('.problem')?.textContent).toContain('Try again in 10 min');
  });

  it('guests get a log-in link instead of Ask ForgeAI; nothing works while the build has problems', () => {
    loggedIn.set(false);
    fixture.componentRef.setInput('hasErrors', true);
    fixture.detectChanges();

    expect(page().textContent).toContain('Log in to ask ForgeAI');
    expect(button('Optimize').disabled).toBe(true);
    expect(page().textContent).toContain('Fix the problems in the build first.');
  });

  it('shows the ForgeAI requests left; with none left, Ask ForgeAI is off but Optimize still works', () => {
    backend.expectOne('/api/forge/quota').flush({ limit: 10, remaining: 0, resetsInSeconds: 600 });
    fixture.detectChanges();

    expect(page().querySelector('.quota')?.textContent).toContain('New ones in 10 min');
    expect(button('Ask ForgeAI').disabled).toBe(true);
    expect(button('Optimize').disabled).toBe(false);
  });
});
