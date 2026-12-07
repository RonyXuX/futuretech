import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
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

  function setPrice(min: string, max: string): void {
    const [minBox, maxBox] = Array.from(page().querySelectorAll<HTMLInputElement>('.price input'));
    minBox.value = min;
    minBox.dispatchEvent(new Event('input'));
    maxBox.value = max;
    maxBox.dispatchEvent(new Event('input'));
    page().querySelector('form.price')!.dispatchEvent(new Event('submit'));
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

    it('applies a price range', () => {
      setPrice('100', '400');

      expect(emitted).toEqual([{ minPrice: 100, maxPrice: 400 }]);
    });

    it('a min above the max is not applied, and says why', () => {
      setPrice('500', '100');

      expect(emitted).toEqual([]);
      expect(page().textContent).toContain('Min must be lower than max.');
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
