import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { errorInterceptor } from '../../core/errors/error.interceptor';
import { SavedBuildSummary } from '../../core/models/saved-build';
import { fakeAuth, provideFakeAuth } from '../../testing/fake-auth';
import { memoryStorage } from '../../testing/memory-storage';
import { BuildDraftService } from './build-draft.service';
import { MyBuildsComponent } from './my-builds.component';

const RIG: SavedBuildSummary = { id: 5, name: 'Gaming rig', source: 'MANUAL', visibility: 'NAMED', useCase: 'GAMING',
  budget: null, partCount: 7, totalPrice: 1499.5, createdAt: '2026-12-01T10:00:00' };
const OFFICE: SavedBuildSummary = { ...RIG, id: 6, name: 'Office PC', visibility: 'PRIVATE', source: 'AI' };

const RIG_DETAIL = { ...RIG, report: {}, items: [
  { productId: 3, sku: 'S3', name: 'Ryzen 7', productType: 'CPU', quantity: 1, unitPrice: 450, lineTotal: 450, available: true },
  { productId: 30, sku: 'S30', name: 'RAM 16GB', productType: 'RAM', quantity: 2, unitPrice: 60, lineTotal: 120, available: true },
  { productId: 20, sku: 'S20', name: 'Old GPU', productType: 'GPU', quantity: 1, unitPrice: 300, lineTotal: 300, available: false },
] };

describe('MyBuildsComponent (My builds on the builder page)', () => {
  let fixture: ComponentFixture<MyBuildsComponent>;
  let backend: HttpTestingController;
  let draft: BuildDraftService;
  let dialog: MatDialog;

  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    TestBed.configureTestingModule({
      imports: [MyBuildsComponent],
      providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting(),
        provideFakeAuth(fakeAuth(7))],
    });
    backend = TestBed.inject(HttpTestingController);
    draft = TestBed.inject(BuildDraftService);
    dialog = TestBed.inject(MatDialog);
  });

  function show(builds: SavedBuildSummary[]): void {
    fixture = TestBed.createComponent(MyBuildsComponent);
    fixture.detectChanges();
    backend.expectOne('/api/builds').flush(builds);
    fixture.detectChanges();
  }

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function openButton(index: number): HTMLButtonElement {
    return page().querySelectorAll<HTMLButtonElement>('li button[mat-stroked-button]')[index];
  }

  it('lists the builds with parts, total, who can see them and the 20 limit', () => {
    show([RIG, OFFICE]);

    expect(page().querySelector('.count')?.textContent).toContain('2/20');
    const first = page().querySelector('li')!.textContent!;
    expect(first).toContain('Gaming rig');
    expect(first).toContain('7 parts');
    expect(first).toContain('$1,499.50');
    expect(first).toContain('Shared with my name');
    expect(page().querySelectorAll('li')[1].textContent).toContain('ForgeAI');
  });

  it('no builds yet says how to get one', () => {
    show([]);
    expect(page().textContent).toContain('No saved builds yet');
  });

  it('Open loads the parts still sold into the builder and remembers the build', () => {
    show([RIG]);
    openButton(0).click();
    backend.expectOne('/api/builds/5').flush(RIG_DETAIL);
    fixture.detectChanges();

    expect(draft.items()).toEqual([{ productId: 3, quantity: 1 }, { productId: 30, quantity: 2 }]);
    expect(draft.opened()?.name).toBe('Gaming rig');
    expect(draft.hasUnsavedChanges()).toBe(true);   // the GPU that is no longer sold is missing
    expect(page().querySelector('li.open')).not.toBeNull();
  });

  it('Open with unsaved parts in the builder asks first, and keeps them on "no"', () => {
    draft.choose({ productId: 8, name: 'Board', brand: 'MSI', productType: 'MOTHERBOARD', imageUrl: null, price: 189 });
    const ask = vi.spyOn(dialog, 'open').mockReturnValue({ afterClosed: () => of(false) } as never);
    show([RIG]);
    openButton(0).click();

    expect(ask).toHaveBeenCalled();
    backend.expectNone('/api/builds/5');
    expect(draft.items()).toEqual([{ productId: 8, quantity: 1 }]);
  });

  it('Delete asks first, then deletes; the open build becomes a new unsaved one', () => {
    draft.choose({ productId: 3, name: 'Ryzen 7', brand: 'AMD', productType: 'CPU', imageUrl: null, price: 450 });
    draft.markSaved({ id: 5, name: 'Gaming rig', useCase: null, visibility: 'NAMED' });
    vi.spyOn(dialog, 'open').mockReturnValue({ afterClosed: () => of(true) } as never);
    show([RIG]);

    page().querySelector<HTMLButtonElement>('button[aria-label="Delete Gaming rig"]')!.click();
    backend.expectOne({ method: 'DELETE', url: '/api/builds/5' }).flush(null);
    backend.expectOne('/api/builds').flush([]);

    expect(draft.opened()).toBeNull();
    expect(draft.items()).toHaveLength(1);
  });
});
