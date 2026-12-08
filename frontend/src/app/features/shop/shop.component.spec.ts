import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ProductSummary } from '../../core/models/product';
import { KEEP_SCROLL } from '../../core/scroll/scroll-handling';
import { ShopComponent } from './shop.component';

const GPU: ProductSummary = {
  id: 21, sku: 'FT-GPU-001', name: 'ASUS RTX 5070', brand: 'ASUS', price: 599.99, inStock: true, stockQuantity: 9,
  productType: 'GPU', categorySlug: 'graphics-cards', categoryName: 'Graphics Cards', performanceScore: 80,
  imageUrl: null,
};

describe('ShopComponent (store with search, filters and sort)', () => {
  let fixture: ComponentFixture<ShopComponent>;
  let backend: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ShopComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  /** Opens the shop as if the URL had these query parameters. */
  function open(params: Record<string, string> = {}): void {
    fixture = TestBed.createComponent(ShopComponent);
    for (const [name, value] of Object.entries(params)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    backend.match('/api/categories').forEach((r) => r.flush([]));
    backend.match((r) => r.url === '/api/products/brands').forEach((r) => r.flush(['ASUS', 'MSI']));
    // the filter column's price slider asks for one product each way to know its ends
    backend.match((r) => r.url === '/api/products' && r.params.get('size') === '1')
      .forEach((r) => r.flush({ content: [{ price: 99 }], page: 0, size: 1, totalElements: 1, totalPages: 1 }));
  }

  function productsRequest(): TestRequest {
    return backend.expectOne((r) => r.url === '/api/products' && r.params.get('size') === '12');
  }

  function answer(content: ProductSummary[]): void {
    productsRequest().flush({ content, page: 0, size: 12, totalElements: content.length, totalPages: 1 });
    fixture.detectChanges();
  }

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('sends the filters from the URL to the catalog API', () => {
    open({ category: 'graphics-cards', search: 'rtx', brand: 'ASUS', minPrice: '300', maxPrice: '800',
      inStock: 'true', sort: 'PRICE_ASC', page: '1' });

    const params = productsRequest().request.params;
    expect(params.get('category')).toBe('graphics-cards');
    expect(params.get('search')).toBe('rtx');
    expect(params.get('brand')).toBe('ASUS');
    expect(params.get('minPrice')).toBe('300');
    expect(params.get('maxPrice')).toBe('800');
    expect(params.get('inStock')).toBe('true');
    expect(params.get('sort')).toBe('PRICE_ASC');
    expect(params.get('page')).toBe('1');
  });

  it('ignores hand-edited nonsense in the URL instead of failing', () => {
    open({ sort: 'CHEAPEST', minPrice: '-5', maxPrice: 'abc' });

    const params = productsRequest().request.params;
    expect(params.has('sort')).toBe(false);
    expect(params.has('minPrice')).toBe(false);
    expect(params.has('maxPrice')).toBe(false);
  });

  it('shows the products with a count, each linking to its product page', () => {
    open();
    answer([GPU]);

    expect(page().querySelector('.count')?.textContent).toContain('1 product');
    const link = page().querySelector<HTMLAnchorElement>('.card h3 a')!;
    expect(link.textContent).toContain('ASUS RTX 5070');
    expect(link.getAttribute('href')).toBe('/shop/product/21');
    expect(page().querySelector('.card .price')?.textContent).toContain('$599.99');
  });

  it('a filter change updates the URL (keeping the other filters) and goes back to page 1', () => {
    open({ page: '2' });
    answer([GPU]);

    fixture.componentInstance.update({ brand: 'MSI' });

    expect(navigate).toHaveBeenCalledWith(['/shop'], expect.objectContaining({
      queryParams: { brand: 'MSI', page: null },
      queryParamsHandling: 'merge',
    }));
  });

  it('typing a search updates the URL once, after a short pause', () => {
    vi.useFakeTimers();
    try {
      open();
      answer([GPU]);
      const box = page().querySelector<HTMLInputElement>('input[type="search"]')!;

      for (const text of ['r', 'rt', 'rtx ']) {
        box.value = text;
        box.dispatchEvent(new Event('input'));
      }
      vi.advanceTimersByTime(300);

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/shop'], expect.objectContaining({
        queryParams: { search: 'rtx', page: null },
        replaceUrl: true,
      }));
    } finally {
      vi.useRealTimers();
    }
  });

  it('no results with filters on: offers to clear them', () => {
    open({ brand: 'Nobody' });
    answer([]);

    expect(page().textContent).toContain('No products match these filters.');
    page().querySelector<HTMLButtonElement>('app-empty-state button')!.click();

    expect(navigate).toHaveBeenCalledWith(['/shop'], expect.objectContaining({
      queryParams: { search: null, brand: null, minPrice: null, maxPrice: null, inStock: null, page: null },
    }));
  });

  it('a failed load can be tried again', () => {
    open();
    productsRequest().flush({ detail: 'down' }, { status: 503, statusText: 'x' });
    fixture.detectChanges();

    page().querySelector<HTMLButtonElement>('.status.error button')!.click();
    fixture.detectChanges();

    answer([GPU]);
    expect(page().querySelectorAll('.card')).toHaveLength(1);
  });

  it('a filter change keeps the scroll position (no jump to the top)', () => {
    open();
    answer([GPU]);

    fixture.componentInstance.update({ inStock: true });

    expect(navigate).toHaveBeenCalledWith(['/shop'], expect.objectContaining({ state: KEEP_SCROLL }));
  });

  it('keeps the current products on screen, faded, while the new ones load', async () => {
    open();
    answer([GPU]);

    fixture.componentRef.setInput('brand', 'MSI');
    await fixture.whenStable();
    fixture.detectChanges();

    const results = page().querySelector('.product-results')!;
    expect(results.classList).toContain('refreshing');
    expect(results.getAttribute('aria-busy')).toBe('true');
    expect(page().querySelectorAll('.card')).toHaveLength(1);
    expect(page().textContent).not.toContain('Loading products');

    answer([]);
    expect(page().querySelector('.product-results')!.classList).not.toContain('refreshing');
    expect(page().querySelectorAll('.card')).toHaveLength(0);
  });
});
