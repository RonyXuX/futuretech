import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FilterChange, ShopFiltersComponent } from './shop-filters.component';

describe('ShopFiltersComponent (shop sidebar)', () => {
  let fixture: ComponentFixture<ShopFiltersComponent>;
  let backend: HttpTestingController;
  let emitted: FilterChange[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ShopFiltersComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ShopFiltersComponent);
    fixture.componentRef.setInput('category', 'processors');
    emitted = [];
    fixture.componentInstance.changed.subscribe((c) => emitted.push(c));
    fixture.detectChanges();
  });

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function setPrice(min: string, max: string): void {
    const [minBox, maxBox] = Array.from(page().querySelectorAll<HTMLInputElement>('.price input'));
    minBox.value = min;
    minBox.dispatchEvent(new Event('input'));
    maxBox.value = max;
    maxBox.dispatchEvent(new Event('input'));
    page().querySelector('form.price')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  it('lists only the brands of the open category', () => {
    const request = backend.expectOne((r) => r.url === '/api/products/brands');
    expect(request.request.params.get('category')).toBe('processors');
    request.flush(['AMD', 'Intel']);
    fixture.detectChanges();

    const labels = Array.from(page().querySelectorAll('mat-radio-button')).map((b) => b.textContent?.trim());
    expect(labels).toEqual(['All brands', 'AMD', 'Intel']);
  });

  it('applies a price range', () => {
    setPrice('100', '400');

    expect(emitted).toEqual([{ minPrice: 100, maxPrice: 400 }]);
  });

  it('a min above the max is not applied, and says why', () => {
    setPrice('500', '100');

    expect(emitted).toEqual([]);
    expect(page().textContent).toContain('Min must be lower than max.');
  });

  it('"Clear all" appears only when a filter is on, and clears them all', () => {
    expect(page().querySelector('.clear')).toBeNull();

    fixture.componentRef.setInput('inStock', true);
    fixture.detectChanges();
    page().querySelector<HTMLButtonElement>('.clear')!.click();

    expect(emitted).toEqual([{ brand: null, minPrice: null, maxPrice: null, inStock: null }]);
  });
});
