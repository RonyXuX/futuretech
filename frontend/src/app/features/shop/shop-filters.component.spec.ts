import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FilterChange, ShopFiltersComponent } from './shop-filters.component';

describe('ShopFiltersComponent (filter bar above the products)', () => {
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

  /** Opens a drop-down; Material puts its items in an overlay at the end of the page, not inside the bar. */
  function openMenu(trigger: string): HTMLElement[] {
    page().querySelector<HTMLButtonElement>(trigger)!.click();
    fixture.detectChanges();
    return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-item'));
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

  it('the brand menu lists only the open category\'s brands, and picks one', () => {
    const request = backend.expectOne((r) => r.url === '/api/products/brands');
    expect(request.request.params.get('category')).toBe('processors');
    request.flush(['AMD', 'Intel']);
    fixture.detectChanges();

    const items = openMenu('.pill.brand');
    expect(items.map((i) => i.textContent?.trim())).toEqual(['check All brands', 'AMD', 'Intel']);
    items[1].click();

    expect(emitted).toEqual([{ brand: 'AMD' }]);
  });

  it('a chosen brand shows on its pill, tinted as "on"', () => {
    fixture.componentRef.setInput('brand', 'AMD');
    fixture.detectChanges();

    const pill = page().querySelector('.pill.brand')!;
    expect(pill.textContent).toContain('Brand: AMD');
    expect(pill.classList).toContain('on');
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

  it('"In stock" toggles on and off', () => {
    const pill = () => page().querySelector<HTMLButtonElement>('.pill[aria-pressed]')!;
    pill().click();
    fixture.componentRef.setInput('inStock', true);
    fixture.detectChanges();
    pill().click();

    expect(emitted).toEqual([{ inStock: true }, { inStock: null }]);
  });

  it('sort: the default (Newest) is left out of the URL', () => {
    const items = openMenu('.pill.sort');
    items.find((i) => i.textContent?.includes('Price: low to high'))!.click();
    openMenu('.pill.sort').find((i) => i.textContent?.includes('Newest'))!.click();

    expect(emitted).toEqual([{ sort: 'PRICE_ASC' }, { sort: null }]);
  });

  it('"Clear filters" appears only when a filter is on, and clears them all', () => {
    expect(page().querySelector('.clear')).toBeNull();

    fixture.componentRef.setInput('inStock', true);
    fixture.detectChanges();
    page().querySelector<HTMLButtonElement>('.clear')!.click();

    expect(emitted).toEqual([{ brand: null, minPrice: null, maxPrice: null, inStock: null }]);
  });
});
