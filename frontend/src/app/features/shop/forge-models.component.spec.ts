import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ForgeModelsComponent } from './forge-models.component';

const MODELS = [
  { id: 7, name: 'Forge Elite', author: 'Omar K.', useCase: 'gaming', partCount: 8, totalPrice: 1967.92,
    available: true, sharedAt: '2026-12-02T10:00:00' },
  { id: 3, name: 'Forge Office', author: 'a FutureTech customer', useCase: 'office', partCount: 7,
    totalPrice: 637.93, available: false, sharedAt: '2026-12-01T10:00:00' },
];

describe('ForgeModelsComponent (shop tab)', () => {
  let fixture: ComponentFixture<ForgeModelsComponent>;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ForgeModelsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ForgeModelsComponent);
    fixture.detectChanges();
  });

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function answer(): void {
    backend.expectOne((r) => r.url === '/api/models' && r.params.get('page') === '0')
      .flush({ content: MODELS, page: 0, size: 12, totalElements: 2, totalPages: 1 });
    fixture.detectChanges();
  }

  it('shows each shared build with its author, use case, price and stock', () => {
    answer();

    const cards = Array.from(page().querySelectorAll('.model'));
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain('Forge Elite');
    expect(cards[0].textContent).toContain('Built with ForgeAI by Omar K.');
    expect(cards[0].textContent).toContain('Gaming');
    expect(cards[0].textContent).toContain('$1,967.92');
    expect(cards[0].querySelector('.stock')?.textContent).toContain('All parts in stock');
    expect(cards[1].querySelector('.stock')?.textContent).toContain('Some parts unavailable');
  });

  it('"See parts" loads that build\'s parts once, and hides them again', () => {
    answer();
    const toggle = page().querySelector<HTMLButtonElement>('.model .parts-toggle')!;

    toggle.click();
    fixture.detectChanges();
    backend.expectOne('/api/models/7').flush({
      id: 7, name: 'Forge Elite', author: 'Omar K.', useCase: 'gaming', available: true, sharedAt: '',
      items: [
        { productId: 3, sku: 'FT-CPU-003', name: 'AMD Ryzen 7 9800X3D', productType: 'CPU', quantity: 1,
          unitPrice: 451.99, lineTotal: 451.99, available: true },
        { productId: 9, sku: 'FT-RAM-004', name: 'Corsair 32GB', productType: 'RAM', quantity: 2,
          unitPrice: 100, lineTotal: 200, available: true },
      ],
    });
    fixture.detectChanges();
    expect(page().querySelector('.parts')?.textContent).toContain('AMD Ryzen 7 9800X3D');
    expect(page().querySelector('.parts')?.textContent).toContain('2 × Corsair 32GB');

    toggle.click();
    fixture.detectChanges();
    expect(page().querySelector('.parts')).toBeNull();

    toggle.click();   // opening again uses the parts already loaded: no second request
    fixture.detectChanges();
    backend.expectNone('/api/models/7');
    expect(page().querySelector('.parts')).not.toBeNull();
  });

  it('cart and builder buttons wait for the cart and builder steps', () => {
    answer();

    const buttons = Array.from(page().querySelectorAll<HTMLButtonElement>('.model .actions button'));
    expect(buttons.map((b) => b.textContent?.trim())).toContain('Add all parts to cart');
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });

  it('no shared builds yet: invites the customer to build and share one', () => {
    backend.expectOne((r) => r.url === '/api/models')
      .flush({ content: [], page: 0, size: 12, totalElements: 0, totalPages: 0 });
    fixture.detectChanges();

    expect(page().querySelector('.status')?.textContent).toContain('No shared builds yet');
  });
});
