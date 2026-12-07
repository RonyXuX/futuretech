import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { ProductDetail } from '../../core/models/product';
import { ProductDetailComponent } from './product-detail.component';
import { specRows } from './spec-rows';

const CPU: ProductDetail = {
  id: 3, sku: 'FT-CPU-003', name: 'AMD Ryzen 7 9800X3D', brand: 'AMD', description: '8 cores for gaming.',
  price: 479, inStock: true, stockQuantity: 3, productType: 'CPU',
  category: { id: 1, name: 'Processors', slug: 'processors', description: null },
  warrantyMonths: 36, performanceScore: 92, imageUrl: null,
  specs: { socket: 'AM5', cores: 8, threads: 16, baseClockGhz: 4.7, boostClockGhz: 5.2, tdpWatts: 120,
    integratedGraphics: true },
};

describe('ProductDetailComponent (product page)', () => {
  let fixture: ComponentFixture<ProductDetailComponent>;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ProductDetailComponent],
      // with the app's error interceptor, so the page gets an ApiError (status 404) like in the browser
      providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProductDetailComponent);
    fixture.componentRef.setInput('id', '3');
    fixture.detectChanges();
  });

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function answer(product: ProductDetail): void {
    backend.expectOne('/api/products/3').flush(product);
    fixture.detectChanges();
  }

  it('shows the product: price, low stock, warranty, score and its specs', () => {
    answer(CPU);

    expect(page().querySelector('h1')?.textContent).toContain('AMD Ryzen 7 9800X3D');
    expect(page().querySelector('.price')?.textContent).toContain('$479.00');
    const facts = page().querySelector('.facts')?.textContent;
    expect(facts).toContain('In stock, only 3 left');
    expect(facts).toContain('3 years warranty');
    expect(facts).toContain('Performance score 92 / 100');
    const rows = Array.from(page().querySelectorAll('.specs tr'))
      .map((r) => `${r.querySelector('th')?.textContent?.trim()} ${r.querySelector('td')?.textContent?.trim()}`);
    expect(rows).toContain('Socket AM5');
    expect(rows).toContain('Power (TDP) 120 W');
    expect(rows).toContain('Integrated graphics Yes');
    expect(TestBed.inject(Title).getTitle()).toBe('AMD Ryzen 7 9800X3D | FutureTech');
  });

  it('a PC part offers the ForgeAI builder; an accessory does not', () => {
    answer(CPU);
    expect(page().querySelector('.forge-link')?.getAttribute('href')).toBe('/build?add=3');

    fixture.componentRef.setInput('id', '3');   // same id: load again as an accessory
    fixture.componentInstance.retry();
    fixture.detectChanges();
    answer({ ...CPU, productType: 'ACCESSORY', specs: null, performanceScore: null });

    expect(page().querySelector('.forge-link')).toBeNull();
    expect(page().querySelector('.specs')).toBeNull();
  });

  it('an unknown or hidden product: "not found" with a way back', () => {
    backend.expectOne('/api/products/3').flush({ detail: 'not found' }, { status: 404, statusText: 'x' });
    fixture.detectChanges();

    expect(page().querySelector('h1')?.textContent).toContain('Product not found');
    expect(page().querySelector('a')?.getAttribute('href')).toBe('/shop');
  });
});

describe('specRows', () => {
  it('gives readable names, units and values; empty fields are left out', () => {
    expect(specRows({ capacityGb: 2000, storageType: 'NVME_SSD', modular: false, heightMm: null,
      supportedSockets: ['AM5', 'LGA1700'], screenSizeInches: 15.6 })).toEqual([
      { label: 'Capacity', value: '2 TB' },
      { label: 'Type', value: 'NVMe SSD' },
      { label: 'Modular', value: 'No' },
      { label: 'Supported sockets', value: 'AM5, LGA1700' },
      { label: 'Screen', value: '15.6"' },
    ]);
  });

  it('no specs (accessories): no rows', () => {
    expect(specRows(null)).toEqual([]);
  });
});
