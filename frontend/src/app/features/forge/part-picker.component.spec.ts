import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ProductSummary } from '../../core/models/product';
import { PART_SLOTS } from './part-slots';
import { PartPickerComponent } from './part-picker.component';

const CPU: ProductSummary = { id: 3, sku: 'S3', name: 'Ryzen 7 9800X3D', brand: 'AMD', price: 451.99, inStock: true,
  stockQuantity: 3, productType: 'CPU', categorySlug: 'processors', categoryName: 'Processors', performanceScore: 90, imageUrl: null };

describe('PartPickerComponent', () => {
  let fixture: ComponentFixture<PartPickerComponent>;
  let backend: HttpTestingController;
  let close: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    close = vi.fn();
    TestBed.configureTestingModule({
      imports: [PartPickerComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: PART_SLOTS[0] },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PartPickerComponent);
    fixture.detectChanges();
  });

  it('lists the in-stock products of that slot, cheapest first, and returns the chosen one', () => {
    const request = backend.expectOne((r) => r.url === '/api/products');
    expect(request.request.params.get('category')).toBe('processors');
    expect(request.request.params.get('inStock')).toBe('true');
    expect(request.request.params.get('sort')).toBe('PRICE_ASC');
    request.flush({ content: [CPU], page: 0, size: 8, totalElements: 1, totalPages: 1 });
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('.options')?.textContent).toContain('only 3 left');
    page.querySelector<HTMLButtonElement>('.options button')!.click();

    expect(close).toHaveBeenCalledWith(CPU);
  });

  it('sorting by performance asks again from the first page', () => {
    backend.expectOne((r) => r.url === '/api/products').flush({ content: [], page: 0, size: 8, totalElements: 0, totalPages: 0 });

    fixture.componentInstance.chooseSort('PERFORMANCE');
    fixture.detectChanges();

    const request = backend.expectOne((r) => r.url === '/api/products');
    expect(request.request.params.get('sort')).toBe('PERFORMANCE');
    expect(request.request.params.get('page')).toBe('0');
  });
});
