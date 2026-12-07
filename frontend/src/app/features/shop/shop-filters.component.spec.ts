import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Category } from '../../core/models/product';
import { FilterChange, ShopFiltersComponent } from './shop-filters.component';

const CATEGORIES: Category[] = [
  { id: 1, name: 'Processors', slug: 'processors', description: null },
  { id: 2, name: 'Laptops', slug: 'laptops', description: null },
];

describe('ShopFiltersComponent (filter column on the left)', () => {
  let fixture: ComponentFixture<ShopFiltersComponent>;
  let backend: HttpTestingController;
  let emitted: FilterChange[];

  function create(category?: string): void {
    TestBed.configureTestingModule({
      imports: [ShopFiltersComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ShopFiltersComponent);
    fixture.componentRef.setInput('categories', CATEGORIES);
    if (category) {
      fixture.componentRef.setInput('category', category);
    }
    emitted = [];
    fixture.componentInstance.changed.subscribe((c) => emitted.push(c));
    fixture.detectChanges();
  }

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function pills(): HTMLButtonElement[] {
    return Array.from(page().querySelectorAll<HTMLButtonElement>('.chips .pill'));
  }

  /** The two one-product requests for the slider's ends: cheapest first, then dearest. */
  function priceRequests(): TestRequest[] {
    const cheap = backend.expectOne((r) => r.url === '/api/products' && r.params.get('sort') === 'PRICE_ASC');
    const dear = backend.expectOne((r) => r.url === '/api/products' && r.params.get('sort') === 'PRICE_DESC');
    return [cheap, dear];
  }

  function answerPrices([cheap, dear]: TestRequest[], cheapest: number, dearest: number): void {
    const one = (price: number) => ({ content: [{ price }], page: 0, size: 1, totalElements: 1, totalPages: 1 });
    cheap.flush(one(cheapest));
    dear.flush(one(dearest));
    fixture.detectChanges();
  }

  /** Moves a slider handle like a user would: the value changes while dragging, then the handle is let go. */
  function drag(handle: string, value: number): void {
    const input = page().querySelector<HTMLInputElement>(handle)!;
    input.value = String(value);
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  describe('in a category', () => {
    beforeEach(() => create('processors'));

    it('shows only that category\'s brands as pills, and picks one', () => {
      const request = backend.expectOne((r) => r.url === '/api/products/brands');
      expect(request.request.params.get('category')).toBe('processors');
      request.flush(['AMD', 'Intel']);
      fixture.detectChanges();

      expect(pills().map((p) => p.textContent?.trim())).toEqual(['All', 'AMD', 'Intel']);
      pills()[1].click();

      expect(emitted).toEqual([{ brand: 'AMD' }]);
    });

    it('the price slider runs from the category\'s cheapest to its dearest product', () => {
      const requests = priceRequests();
      const [cheap] = requests;
      expect(cheap.request.params.get('category')).toBe('processors');
      expect(cheap.request.params.get('size')).toBe('1');
      answerPrices(requests, 54.99, 699.99);

      // spread $645 -> steps of $5, ends rounded outwards to $50 and $700
      expect(page().querySelector('.price-label')?.textContent?.trim()).toBe('$50 – $700');
      expect(page().querySelector('.price-ends')?.textContent).toContain('$700');
    });

    it('letting go of a handle filters; a handle left at its end means no limit on that side', () => {
      const requests = priceRequests();
      answerPrices(requests, 54.99, 699.99);

      drag('[matSliderStartThumb]', 200);

      expect(page().querySelector('.price-label')?.textContent?.trim()).toBe('$200 – $700');
      expect(emitted).toEqual([{ minPrice: 200, maxPrice: null }]);
    });

    it('a price from the URL puts the handles there', () => {
      fixture.componentRef.setInput('minPrice', 100);
      fixture.componentRef.setInput('maxPrice', 300);
      const requests = priceRequests();
      answerPrices(requests, 54.99, 699.99);

      const label = page().querySelector('.price-label')!;
      expect(label.textContent?.trim()).toBe('$100 – $300');
      expect(label.classList).toContain('on');
    });

    it('an empty category has no slider', () => {
      priceRequests().forEach((r) => r.flush({ content: [], page: 0, size: 1, totalElements: 0, totalPages: 0 }));
      fixture.detectChanges();

      expect(page().querySelector('mat-slider')).toBeNull();
      expect(page().textContent).toContain('No prices to filter here.');
    });


    it('"In stock only" toggles on and off', () => {
      const pill = () => page().querySelector<HTMLButtonElement>('.pill[aria-pressed]')!;
      pill().click();
      fixture.componentRef.setInput('inStock', true);
      fixture.detectChanges();
      pill().click();

      expect(emitted).toEqual([{ inStock: true }, { inStock: null }]);
    });

    it('sort: the default (Newest) is left out of the URL', () => {
      const open = () => {
        page().querySelector<HTMLButtonElement>('.pill.sort')!.click();
        fixture.detectChanges();
        // Material puts menu items in an overlay at the end of the page, not inside the component
        return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-item'));
      };
      open().find((i) => i.textContent?.includes('Price: low to high'))!.click();
      open().find((i) => i.textContent?.includes('Newest'))!.click();

      expect(emitted).toEqual([{ sort: 'PRICE_ASC' }, { sort: null }]);
    });

    it('"Clear all" appears only when a filter is on, and clears them all', () => {
      expect(page().querySelector('.clear')).toBeNull();

      fixture.componentRef.setInput('inStock', true);
      fixture.detectChanges();
      page().querySelector<HTMLButtonElement>('.clear')!.click();

      expect(emitted).toEqual([{ brand: null, minPrice: null, maxPrice: null, inStock: null }]);
    });
  });

  describe('on the All tab (too many brands to list at once)', () => {
    beforeEach(() => create());

    it('loads no brands up front; lists the categories instead', () => {
      backend.expectNone((r) => r.url === '/api/products/brands');
      const groups = Array.from(page().querySelectorAll('.group')).map((g) => g.textContent?.trim());

      expect(groups).toEqual(['chevron_right Processors', 'chevron_right Laptops']);
    });

    it('opening a category shows its brands (loaded once); picking one opens that category with the brand', () => {
      const processors = () => page().querySelector<HTMLButtonElement>('.group')!;
      processors().click();
      fixture.detectChanges();
      backend.expectOne((r) => r.url === '/api/products/brands' && r.params.get('category') === 'processors')
        .flush(['AMD', 'Intel']);
      fixture.detectChanges();

      expect(pills().map((p) => p.textContent?.trim())).toEqual(['AMD', 'Intel']);
      pills()[1].click();
      expect(emitted).toEqual([{ category: 'processors', brand: 'Intel' }]);

      processors().click();   // close
      processors().click();   // open again: no second request
      fixture.detectChanges();
      backend.expectNone((r) => r.url === '/api/products/brands');
      expect(pills()).toHaveLength(2);
    });
  });
});
