import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { RestockDialogComponent } from './restock-dialog.component';

describe('RestockDialogComponent', () => {
  let fixture: ComponentFixture<RestockDialogComponent>;
  let backend: HttpTestingController;
  let close: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: { productId: 9, name: 'Corsair RM750e', stockQuantity: 2 } },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RestockDialogComponent);
    fixture.detectChanges();
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function save(): void {
    el().querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    fixture.detectChanges();
  }

  it('a quick +10 shows the new stock, adds it, and hands back the updated product', () => {
    Array.from(el().querySelectorAll<HTMLButtonElement>('.pill')).find((b) => b.textContent!.includes('+10'))!.click();
    fixture.detectChanges();
    expect(el().textContent).toContain('New stock: 12');

    save();
    const call = backend.expectOne('/api/admin/products/9/stock');
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toEqual({ amount: 10 });
    call.flush({ id: 9, name: 'Corsair RM750e', stockQuantity: 12 });

    expect(close).toHaveBeenCalledWith(expect.objectContaining({ stockQuantity: 12 }));
  });

  it('removing more than there is, 0 and half pieces are refused before asking the server', () => {
    for (const bad of [-3, 0, 1.5]) {
      fixture.componentInstance.amount.setValue(bad);
      fixture.detectChanges();
      save();
    }
    backend.expectNone('/api/admin/products/9/stock');
    expect(close).not.toHaveBeenCalled();
  });

  it('sold meanwhile (409): the reason is shown and the pop-up stays open', () => {
    fixture.componentInstance.amount.setValue(-2);
    save();
    backend.expectOne('/api/admin/products/9/stock').flush(
      { status: 409, detail: 'Only 1 in stock, so -2 would make it negative.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(el().querySelector('[role=alert]')?.textContent).toContain('Only 1 in stock');
    expect(close).not.toHaveBeenCalled();
  });
});
