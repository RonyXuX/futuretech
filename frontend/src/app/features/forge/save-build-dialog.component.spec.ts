import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { SaveBuildData, SaveBuildDialogComponent } from './save-build-dialog.component';

const ITEMS = [{ productId: 3, quantity: 1 }, { productId: 30, quantity: 2 }];
const SAVED = { id: 12, name: 'Gaming rig', source: 'MANUAL', visibility: 'PRIVATE', useCase: 'GAMING', budget: null,
  createdAt: '2026-12-08T10:00:00', items: [], report: {} };

describe('SaveBuildDialogComponent (the save pop-up)', () => {
  let fixture: ComponentFixture<SaveBuildDialogComponent>;
  let backend: HttpTestingController;
  let close: ReturnType<typeof vi.fn>;

  function open(data: Partial<SaveBuildData> = {}): void {
    close = vi.fn();
    TestBed.configureTestingModule({
      imports: [SaveBuildDialogComponent],
      providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: { opened: null, items: ITEMS, shareable: true, ...data } },
        { provide: MatDialogRef, useValue: { close } }],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SaveBuildDialogComponent);
    fixture.detectChanges();
  }

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function button(text: string): HTMLButtonElement {
    return Array.from(page().querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === text)!;
  }

  function radio(value: string): HTMLInputElement {
    return page().querySelector<HTMLInputElement>(`mat-radio-button[value="${value}"] input`)!;
  }

  it('a new build: POST with the trimmed name, use case, parts and Private by default, then closes with it', () => {
    open();
    fixture.componentInstance.form.patchValue({ name: '  Gaming rig ', useCase: 'GAMING' });
    button('Save').click();

    const call = backend.expectOne({ method: 'POST', url: '/api/builds' });
    expect(call.request.body).toEqual({ name: 'Gaming rig', useCase: 'GAMING', items: ITEMS, visibility: 'PRIVATE' });
    call.flush(SAVED);
    expect(close).toHaveBeenCalledWith(SAVED);
  });

  it('a name is required', () => {
    open();
    button('Save').click();
    fixture.detectChanges();

    backend.expectNone('/api/builds');
    expect(page().querySelector('mat-error')?.textContent).toContain('Give your build a name');
  });

  it('a build that is not compatible and complete can only be private', () => {
    open({ shareable: false });

    expect(radio('ANONYMOUS').disabled).toBe(true);
    expect(radio('NAMED').disabled).toBe(true);
    expect(page().textContent).toContain('Only a compatible, complete build can be shared.');
  });

  it('an open saved build: "Save changes" updates it (PUT), "Save as new" makes another (POST)', () => {
    open({ opened: { id: 12, ownerId: 7, name: 'Gaming rig', useCase: null, visibility: 'NAMED', items: [] } });
    expect(fixture.componentInstance.form.getRawValue()).toEqual({ name: 'Gaming rig', useCase: '', visibility: 'NAMED' });

    button('Save changes').click();
    expect(backend.expectOne({ method: 'PUT', url: '/api/builds/12' }).request.body.visibility).toBe('NAMED');

    button('Save as new').click();
    backend.expectOne({ method: 'POST', url: '/api/builds' });
  });

  it('a shared build that broke is saved as private, and the pop-up says so', () => {
    open({ shareable: false, opened: { id: 12, ownerId: 7, name: 'Gaming rig', useCase: null, visibility: 'NAMED', items: [] } });

    expect(fixture.componentInstance.form.controls.visibility.value).toBe('PRIVATE');
    expect(page().textContent).toContain('saving it like this makes it private');
  });

  it('the 20-build limit (409) is shown in the pop-up, which stays open', () => {
    open();
    fixture.componentInstance.form.patchValue({ name: 'One too many' });
    button('Save').click();
    backend.expectOne('/api/builds').flush({ status: 409, detail: 'You can keep at most 20 saved builds. Delete one first.' },
      { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(page().querySelector('.error')?.textContent).toContain('at most 20 saved builds');
    expect(close).not.toHaveBeenCalled();
  });
});
