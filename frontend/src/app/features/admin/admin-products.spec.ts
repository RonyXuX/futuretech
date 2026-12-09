import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { Role } from '../../core/models/auth';
import { actAs } from '../../testing/act-as';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { AdminProduct, AdminProductSummary, PRODUCT_TYPES, SPEC_FIELDS, specKindOf } from '../../core/models/admin-product';
import { PageResponse } from '../../core/models/page';
import { AdminProductFormComponent } from './admin-product-form.component';
import { AdminProductsComponent } from './admin-products.component';
import { buildSpecsGroup, specsRequest } from './spec-form';

const RYZEN: AdminProduct = {
  id: 5, sku: 'FT-CPU-005', name: 'AMD Ryzen 7 7800X3D', brand: 'AMD', description: 'Gaming CPU', price: 449.99,
  inStock: true, stockQuantity: 12, productType: 'CPU',
  category: { id: 1, name: 'Processors', slug: 'processors', description: null },
  warrantyMonths: 36, performanceScore: 88, imageUrl: null, active: true, costPrice: 400,
  specs: { socket: 'AM5', cores: 8, threads: 16, baseClockGhz: 4.2, boostClockGhz: 5, tdpWatts: 120, integratedGraphics: true },
};

function summary(p: AdminProduct): AdminProductSummary {
  return { id: p.id, sku: p.sku, name: p.name, brand: p.brand, price: p.price, inStock: p.inStock,
    stockQuantity: p.stockQuantity, productType: p.productType, categorySlug: p.category.slug,
    categoryName: p.category.name, performanceScore: p.performanceScore, imageUrl: p.imageUrl, active: p.active };
}

function setUp(role: Role = 'ADMIN'): HttpTestingController {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
  });
  actAs(TestBed.inject(AuthService), role);
  return TestBed.inject(HttpTestingController);
}

function el(fixture: ComponentFixture<unknown>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

describe('spec form helpers', () => {
  it('every product type has a spec kind with fields, except accessories and peripherals', () => {
    for (const { type } of PRODUCT_TYPES) {
      const kind = specKindOf(type);
      if (type === 'ACCESSORY' || type === 'PERIPHERAL') {
        expect(kind).toBeNull();
      } else {
        expect(SPEC_FIELDS[kind!].length).toBeGreaterThan(0);
      }
    }
  });

  it('a cooler: socket list as text <-> array, and only the field its type needs', () => {
    const group = buildSpecsGroup('COOLER', { coolerType: 'LIQUID', heightMm: null, radiatorMm: 360,
      supportedSockets: ['AM5', 'LGA1700'] });
    expect(group.get('supportedSockets')!.value).toBe('AM5, LGA1700');
    expect(group.get('heightMm')!.disabled).toBe(true);

    group.get('supportedSockets')!.setValue(' AM5 ,LGA1851,, ');
    expect(specsRequest('COOLER', group)).toEqual({ kind: 'COOLER', coolerType: 'LIQUID', heightMm: null,
      radiatorMm: 360, supportedSockets: ['AM5', 'LGA1851'] });
  });

  it('a laptop/desktop: blank optional text and numbers are sent as null', () => {
    const group = buildSpecsGroup('COMPUTER');
    group.patchValue({ cpuModel: 'Core i7', gpuModel: 'RTX 4060', ramGb: 16, storageGb: 1000, operatingSystem: '  ' });
    expect(group.valid).toBe(true);
    expect(specsRequest('COMPUTER', group)).toEqual({ kind: 'COMPUTER', cpuModel: 'Core i7', gpuModel: 'RTX 4060',
      ramGb: 16, storageGb: 1000, screenSizeInches: null, operatingSystem: null });
  });
});

describe('AdminProductsComponent (/admin/products)', () => {
  it('lists visible and hidden products; Hide/Show changes the row without reloading', () => {
    const backend = setUp();
    const fixture = TestBed.createComponent(AdminProductsComponent);
    fixture.detectChanges();
    backend.expectOne('/api/admin/products?page=0&size=20').flush(
      { content: [summary(RYZEN)], page: 0, size: 20, totalElements: 1, totalPages: 1 } as PageResponse<AdminProductSummary>);
    fixture.detectChanges();

    expect(el(fixture).querySelector('a.row')?.getAttribute('href')).toBe('/admin/products/5');
    el(fixture).querySelector<HTMLButtonElement>('button.toggle')!.click();
    const call = backend.expectOne('/api/admin/products/5/active');
    expect(call.request.body).toEqual({ active: false });
    call.flush({ ...RYZEN, active: false });
    fixture.detectChanges();

    expect(el(fixture).querySelector('li.product')?.classList).toContain('off');
    expect(el(fixture).querySelector('button.toggle')?.textContent).toContain('Hidden');
  });

  it('filters come from the URL; a filter change keeps the others and goes back to page 1', () => {
    const backend = setUp();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AdminProductsComponent);
    fixture.componentRef.setInput('category', 'processors');
    fixture.componentRef.setInput('active', 'false');
    fixture.componentRef.setInput('page', '1');
    fixture.detectChanges();
    backend.expectOne('/api/admin/products?page=1&size=20&category=processors&active=false')
      .flush({ content: [], page: 1, size: 20, totalElements: 0, totalPages: 0 });

    fixture.componentInstance.update({ active: true });

    expect(navigate).toHaveBeenCalledWith(['/admin/products'], expect.objectContaining({
      queryParams: { active: true, page: null }, queryParamsHandling: 'merge' }));
  });
});

describe('AdminProductFormComponent (/admin/products/new, /:id)', () => {
  let backend: HttpTestingController;
  let fixture: ComponentFixture<AdminProductFormComponent>;

  beforeEach(() => {
    backend = setUp();
    fixture = TestBed.createComponent(AdminProductFormComponent);
  });

  function labels(): string[] {
    return Array.from(el(fixture).querySelectorAll('section.block:nth-of-type(2) label')).map((l) => l.textContent!.trim());
  }

  function submit(): void {
    el(fixture).querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    fixture.detectChanges();
  }

  it('editing: fills the form, locks the type, and sends the whole product with its specs', () => {
    fixture.componentRef.setInput('id', '5');
    fixture.detectChanges();
    backend.expectOne('/api/admin/products/5').flush(RYZEN);
    fixture.detectChanges();

    expect(el(fixture).querySelector<HTMLSelectElement>('#productType')!.disabled).toBe(true);
    expect(el(fixture).querySelector<HTMLInputElement>('#spec-socket')!.value).toBe('AM5');
    fixture.componentInstance.form.controls.price.setValue(399.99);
    submit();

    const call = backend.expectOne('/api/admin/products/5');
    expect(call.request.method).toBe('PUT');
    expect(call.request.body).toEqual({
      sku: 'FT-CPU-005', name: 'AMD Ryzen 7 7800X3D', brand: 'AMD', description: 'Gaming CPU', imageUrl: null,
      price: 399.99, costPrice: 400, stockQuantity: 12, categorySlug: 'processors', productType: 'CPU', warrantyMonths: 36,
      performanceScore: 88,
      specs: { kind: 'CPU', socket: 'AM5', cores: 8, threads: 16, baseClockGhz: 4.2, boostClockGhz: 5, tdpWatts: 120,
        integratedGraphics: true },
    });
  });

  it('the cost price shows the margin as you type, and a cost above the price says it is a loss', () => {
    fixture.componentRef.setInput('id', '5');
    fixture.detectChanges();
    backend.expectOne('/api/admin/products/5').flush({ ...RYZEN, price: 450, costPrice: 405 });
    fixture.detectChanges();

    expect(el(fixture).querySelector<HTMLInputElement>('#costPrice')!.value).toBe('405');
    expect(el(fixture).textContent).toContain('Margin 10.0% ($45.00 a piece)');

    fixture.componentInstance.form.controls.costPrice.setValue(470);
    fixture.detectChanges();
    expect(el(fixture).textContent).toContain('Sold at a loss: $20.00 a piece below cost.');
  });

  it('new: the spec fields follow the chosen type; accessories have none', () => {
    fixture.detectChanges();
    expect(labels()).toContain('Socket');

    fixture.componentInstance.form.controls.productType.setValue('GPU');
    fixture.detectChanges();
    expect(labels()).toContain('Video memory (GB)');
    expect(labels()).not.toContain('Socket');

    fixture.componentInstance.form.controls.productType.setValue('ACCESSORY');
    fixture.detectChanges();
    expect(el(fixture).textContent).toContain('Accessory products have no specs.');
  });

  it('picking a liquid cooler swaps the height field for the radiator size', () => {
    fixture.componentInstance.form.controls.productType.setValue('COOLER');
    fixture.detectChanges();
    expect(labels()).toContain('Height (mm)');
    expect(labels()).not.toContain('Radiator size (mm)');

    fixture.componentInstance.form.controls.specs.get('coolerType')!.setValue('LIQUID');
    fixture.detectChanges();
    expect(labels()).toContain('Radiator size (mm)');
    expect(labels()).not.toContain('Height (mm)');
  });

  it('nothing is sent while fields are missing', () => {
    fixture.detectChanges();
    submit();

    backend.expectNone('/api/admin/products');
    expect(el(fixture).querySelector('[role=alert]')?.textContent).toContain('Some fields need fixing');
  });

  it("the backend's field errors land on the field, specs too; a new product opens its edit page", () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture.detectChanges();
    fixture.componentInstance.form.patchValue({ sku: 'FT-CPU-099', name: 'Test CPU', brand: 'AMD', price: 100, costPrice: 80 });
    fixture.componentInstance.form.controls.specs.patchValue({ socket: 'AM5', cores: 8, threads: 4, baseClockGhz: 4,
      tdpWatts: 65 });
    submit();

    backend.expectOne('/api/admin/products').flush(
      { status: 400, detail: 'Some fields are invalid.', errors: { 'specs.threads': 'must be at least the number of cores' } },
      { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(el(fixture).textContent).toContain('must be at least the number of cores');

    fixture.componentInstance.form.controls.specs.get('threads')!.setValue(16);
    submit();
    const call = backend.expectOne('/api/admin/products');
    expect(call.request.method).toBe('POST');
    call.flush({ ...RYZEN, id: 99, name: 'Test CPU' });
    expect(navigate).toHaveBeenCalledWith(['/admin/products', 99], { replaceUrl: true });
  });
});

describe('products as STAFF', () => {
  it('the list has Restock, but no Hide/Show button and no New product', () => {
    const backend = setUp('STAFF');
    const fixture = TestBed.createComponent(AdminProductsComponent);
    fixture.detectChanges();
    backend.expectOne('/api/admin/products?page=0&size=20').flush(
      { content: [summary(RYZEN)], page: 0, size: 20, totalElements: 1, totalPages: 1 } as PageResponse<AdminProductSummary>);
    fixture.detectChanges();

    expect(el(fixture).querySelector('button.restock')).not.toBeNull();
    expect(el(fixture).querySelector('button.toggle')).toBeNull();
    expect(el(fixture).querySelector('.toggle.state')?.textContent).toContain('Visible');
    expect(el(fixture).querySelector('a.new')).toBeNull();
  });

  it('the product page is read-only, with Restock still there', () => {
    const backend = setUp('STAFF');
    const fixture = TestBed.createComponent(AdminProductFormComponent);
    fixture.componentRef.setInput('id', '5');
    fixture.detectChanges();
    backend.expectOne('/api/admin/products/5').flush(RYZEN);
    fixture.detectChanges();

    expect(el(fixture).querySelector<HTMLInputElement>('#spec-socket')!.disabled).toBe(true);
    expect(fixture.componentInstance.form.disabled).toBe(true);
    expect(el(fixture).querySelector('button[type=submit]')).toBeNull();
    // the store's margin is admin only
    expect(el(fixture).querySelector('#costPrice')).toBeNull();
    const buttons = Array.from(el(fixture).querySelectorAll('.head button')).map((b) => b.textContent!.trim());
    expect(buttons).toEqual([expect.stringContaining('Restock')]);
  });
});
