import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ModelShowcaseComponent, SLIDE_SECONDS } from './model-showcase.component';

function line(productId: number, productType: string, name: string, lineTotal: number, quantity = 1) {
  return { productId, sku: `SKU-${productId}`, name, productType, quantity, unitPrice: lineTotal, lineTotal,
    available: true };
}

const MODELS = [
  { id: 7, name: 'Forge Elite', author: 'Omar K.', useCase: 'gaming', available: true, sharedAt: '',
    items: [line(3, 'CPU', 'AMD Ryzen 7 9800X3D', 451.99), line(34, 'GPU', 'RTX 5070 Ti', 1003.99),
      line(80, 'RAM', 'Corsair 32GB', 200, 2), line(120, 'CASE', 'Q300L', 50)] },
  { id: 3, name: 'Forge Office', author: 'a FutureTech customer', useCase: 'office', available: true, sharedAt: '',
    items: [line(30, 'CPU', 'AMD Ryzen 5 8600G', 224.99), line(93, 'STORAGE', 'WD SN7100 1TB', 64.99)] },
];

describe('ModelShowcaseComponent (home slideshow of ForgeAI models)', () => {
  let fixture: ComponentFixture<ModelShowcaseComponent>;
  let backend: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [ModelShowcaseComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ModelShowcaseComponent);
    fixture.detectChanges();
  });

  afterEach(() => vi.useRealTimers());

  function answer(): void {
    backend.expectOne((r) => r.url === '/api/models').flush({
      content: MODELS.map((m) => ({ id: m.id, name: m.name })), page: 0, size: 6, totalElements: 2, totalPages: 1,
    });
    for (const m of MODELS) {
      backend.expectOne(`/api/models/${m.id}`).flush(m);
    }
    fixture.detectChanges();
  }

  function slide(): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector('.slide');
  }

  it('shows the newest shared build: who built it, its key parts and today\'s price', () => {
    answer();

    expect(slide()?.querySelector('h3')?.textContent?.trim()).toBe('Forge Elite');
    expect(slide()?.textContent).toContain('Built with ForgeAI by Omar K.');
    expect(slide()?.textContent).toContain('Gaming');
    const specs = Array.from(slide()!.querySelectorAll('.specs li')).map((li) => li.textContent?.trim());
    expect(specs.join(' | ')).toContain('AMD Ryzen 7 9800X3D');
    expect(specs.join(' | ')).toContain('2 × Corsair 32GB');
    expect(specs.join(' | ')).not.toContain('Q300L');   // the case isn't a key part
    expect(slide()?.textContent).toContain('$1,705.98');
  });

  it('moves on by itself, wraps around, and the link opens the ForgeAI Models tab', () => {
    answer();

    vi.advanceTimersByTime(SLIDE_SECONDS * 1000);
    fixture.detectChanges();
    expect(slide()?.querySelector('h3')?.textContent?.trim()).toBe('Forge Office');

    vi.advanceTimersByTime(SLIDE_SECONDS * 1000);
    fixture.detectChanges();
    expect(slide()?.querySelector('h3')?.textContent?.trim()).toBe('Forge Elite');
    expect(slide()?.querySelector('a')?.getAttribute('href')).toBe('/shop?category=forgeai-models#shop');
  });

  it('stays put while paused, and the arrows go both ways', () => {
    answer();
    fixture.componentInstance.paused.set(true);

    vi.advanceTimersByTime(3 * SLIDE_SECONDS * 1000);
    fixture.componentInstance.previous();
    fixture.detectChanges();

    expect(slide()?.querySelector('h3')?.textContent?.trim()).toBe('Forge Office');
  });

  it('when loading fails, nothing is shown (it is decoration)', () => {
    backend.expectOne((r) => r.url === '/api/models').flush(null, { status: 500, statusText: 'Error' });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.showcase')).toBeNull();
  });
});
