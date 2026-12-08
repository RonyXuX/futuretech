import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { CartService } from '../../core/cart/cart.service';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { CompatibilityReport } from '../../core/models/forge';
import { fakeAuth, FakeAuth, provideFakeAuth } from '../../testing/fake-auth';
import { memoryStorage } from '../../testing/memory-storage';
import { BuildComponent } from './build.component';
import { BuildDraftService } from './build-draft.service';

const CPU = { productId: 3, name: 'Ryzen 7 9800X3D', brand: 'AMD', productType: 'CPU' as const, imageUrl: null, price: 451.99 };
const BOARD = { productId: 8, name: 'B650 Board', brand: 'MSI', productType: 'MOTHERBOARD' as const, imageUrl: null, price: 189.99 };

function report(overrides: Partial<CompatibilityReport> = {}): CompatibilityReport {
  return { compatible: true, complete: false, errors: [], warnings: [], missingParts: ['RAM', 'PSU', 'CASE'],
    estimatedWattage: 220, totalPrice: 641.98, ...overrides };
}

describe('BuildComponent (/build, the ForgeAI builder)', () => {
  let fixture: ComponentFixture<BuildComponent>;
  let backend: HttpTestingController;
  let draft: BuildDraftService;
  let auth: FakeAuth;

  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    auth = fakeAuth();
    TestBed.configureTestingModule({
      imports: [BuildComponent],
      providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting(),
        provideFakeAuth(auth)],
    });
    backend = TestBed.inject(HttpTestingController);
    draft = TestBed.inject(BuildDraftService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  async function open(inputs: Record<string, string> = {}): Promise<void> {
    fixture = TestBed.createComponent(BuildComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await settle();
  }

  /** Lets the 250 ms pause before a check pass, then renders. */
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 300));
    fixture.detectChanges();
  }

  function checkRequest(): TestRequest {
    return backend.expectOne('/api/forge/check');
  }

  function answer(r: CompatibilityReport): void {
    checkRequest().flush(r);
    fixture.detectChanges();
  }

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the 8 part slots and asks to start with a CPU', async () => {
    await open();
    answer(report({ missingParts: ['CPU', 'MOTHERBOARD', 'RAM', 'STORAGE', 'PSU', 'CASE', 'COOLER'], estimatedWattage: null,
      totalPrice: 0 }));

    expect(page().querySelectorAll('.slot')).toHaveLength(8);
    expect(page().querySelector('.summary')?.textContent).toContain('Start with a processor (CPU)');
  });

  it('sends only ids and quantities to the rule engine', async () => {
    draft.choose(CPU);
    draft.choose(BOARD);
    await open();

    const request = checkRequest();
    expect(request.request.body).toEqual({ items: [{ productId: 3, quantity: 1 }, { productId: 8, quantity: 1 }] });
    request.flush(report());
  });

  it('a problem is listed and the parts involved are marked', async () => {
    draft.choose(CPU);
    draft.choose(BOARD);
    await open();
    answer(report({ compatible: false, errors: [{ rule: 'socket', severity: 'ERROR',
      message: 'The CPU (AM5) does not fit the motherboard socket (LGA1700).', productIds: [3, 8] }] }));

    const summary = page().querySelector('.summary')!.textContent!;
    expect(summary).toContain('$641.98');
    expect(summary).toContain('About 220 W');
    expect(summary).toContain('1 problem to fix');
    expect(summary).toContain('does not fit the motherboard socket');
    expect(summary).toContain('Still needed: Memory (RAM), Power supply (PSU), Case');
    expect(page().querySelectorAll('.part.error')).toHaveLength(2);
  });

  it('shows progress and the rule checklist: compared parts green, the rest waiting', async () => {
    draft.choose(CPU);
    draft.choose(BOARD);
    await open();
    answer(report({ missingParts: ['RAM', 'GPU', 'STORAGE', 'PSU', 'CASE', 'COOLER'] }));

    expect(page().querySelector('.progress')?.textContent).toContain('2 of 8 parts chosen');
    expect(page().querySelector('.progress')?.getAttribute('aria-valuenow')).toBe('2');
    const rows = Array.from(page().querySelectorAll('.rule-checks li'));
    expect(rows).toHaveLength(9);
    const socket = rows.find((li) => li.textContent!.includes('CPU socket'))!;
    expect(socket.getAttribute('data-state')).toBe('ok');
    expect(rows.filter((li) => li.getAttribute('data-state') === 'waiting')).toHaveLength(8);
  });

  it('a CPU with built-in graphics: the GPU slot says Optional and 7 parts are needed', async () => {
    draft.choose(CPU);
    await open();
    answer(report({ missingParts: ['MOTHERBOARD', 'RAM', 'STORAGE', 'PSU', 'CASE', 'COOLER'] }));

    const gpu = Array.from(page().querySelectorAll('.slot')).find((li) => li.textContent!.includes('Graphics card'))!;
    expect(gpu.querySelector('.tag')?.textContent).toContain('Optional');
    expect(page().querySelector('.progress-text')?.textContent).toContain('1 of 7 parts chosen');
  });

  it('an empty slot is one big Choose button', async () => {
    await open();
    answer(report({ missingParts: ['CPU'] }));
    const cpu = page().querySelectorAll('.slot')[0];
    expect(cpu.classList).toContain('empty');
    expect(cpu.querySelector('.tag.needed')).not.toBeNull();
    expect(cpu.querySelector('button.choose-empty')?.textContent).toContain('Choose');
  });

  it('a complete build without errors says so', async () => {
    draft.choose(CPU);
    await open();
    answer(report({ complete: true, missingParts: [] }));

    expect(page().querySelector('.verdict')?.textContent).toContain('Compatible and complete');
  });

  it('every change is checked again (old report stays on screen meanwhile)', async () => {
    draft.choose(CPU);
    await open();
    answer(report());

    draft.remove(3);
    fixture.detectChanges();
    expect(page().querySelector('.summary')?.textContent).toContain('$641.98');
    await settle();
    expect(checkRequest().request.body).toEqual({ items: [] });
  });

  it('?add=<id> (from a product page) puts that part in the build', async () => {
    await open({ add: '3' });
    backend.expectOne('/api/products/3').flush({ id: 3, sku: 'S3', name: CPU.name, brand: 'AMD', description: null,
      price: 451.99, inStock: true, stockQuantity: 5, productType: 'CPU', category: { id: 1, name: 'Processors', slug: 'processors', description: null },
      warrantyMonths: 36, performanceScore: 90, imageUrl: null, specs: null });

    expect(draft.items()).toEqual([{ productId: 3, quantity: 1 }]);
  });

  it('?model=<id> opens a shared build (empty builder: no question asked)', async () => {
    await open({ model: '7' });
    backend.expectOne('/api/models/7').flush({ id: 7, name: 'Forge Elite', author: 'Omar K.', useCase: 'gaming',
      available: false, sharedAt: '', items: [
        { productId: 3, sku: 'S3', name: CPU.name, productType: 'CPU', quantity: 1, unitPrice: 451.99, lineTotal: 451.99, available: true },
        { productId: 20, sku: 'S20', name: 'Old GPU', productType: 'GPU', quantity: 1, unitPrice: 300, lineTotal: 300, available: false },
      ] });

    expect(draft.items()).toEqual([{ productId: 3, quantity: 1 }]);
  });

  it('?model=<id> with parts already in the builder asks first, and keeps them on "no"', async () => {
    draft.choose(BOARD);
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(false) } as never);
    await open({ model: '7' });
    backend.expectOne('/api/models/7').flush({ id: 7, name: 'Forge Elite', author: 'Omar K.', useCase: null,
      available: true, sharedAt: '', items: [
        { productId: 3, sku: 'S3', name: CPU.name, productType: 'CPU', quantity: 1, unitPrice: 451.99, lineTotal: 451.99, available: true },
      ] });

    expect(TestBed.inject(MatDialog).open).toHaveBeenCalled();
    expect(draft.items()).toEqual([{ productId: 8, quantity: 1 }]);
  });

  it('"Add all to cart" puts every part in the cart with its quantity', async () => {
    draft.choose(CPU);
    draft.choose({ ...BOARD, productId: 30, productType: 'RAM', name: 'RAM 16GB' });
    draft.choose({ ...BOARD, productId: 30, productType: 'RAM', name: 'RAM 16GB' });
    await open();
    answer(report());

    page().querySelector<HTMLButtonElement>('button.cart')!.click();

    expect(TestBed.inject(CartService).items().map((i) => [i.productId, i.quantity])).toEqual([[3, 1], [30, 2]]);
  });

  it('guests see "Log in to save" (back to the builder after) and no My builds panel', async () => {
    draft.choose(CPU);
    await open();
    answer(report());

    const login = page().querySelector<HTMLAnchorElement>('a.save')!;
    expect(login.textContent).toContain('Log in to save');
    expect(login.getAttribute('href')).toBe('/login?returnUrl=%2Fbuild');
    expect(page().querySelector('app-my-builds')).toBeNull();
  });

  it('shows which saved build is being edited, and when it has unsaved changes', async () => {
    auth.user.set({ id: 7 });
    draft.choose(CPU);
    draft.markSaved({ id: 5, name: 'Gaming rig', useCase: null, visibility: 'PRIVATE' });
    await open();
    answer(report());
    expect(page().querySelector('.editing')?.textContent).toContain('Editing Gaming rig');
    expect(page().querySelector('.unsaved')).toBeNull();

    draft.choose(BOARD);
    await settle();
    answer(report());
    expect(page().querySelector('.unsaved')?.textContent).toContain('unsaved changes');
  });
});
