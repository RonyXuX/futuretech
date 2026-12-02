import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DesktopShowcaseComponent, SLIDE_SECONDS } from './desktop-showcase.component';

const DESKTOPS = [
  { id: 143, name: 'FutureTech Forge Gamer', price: 1151.99, gpu: 'RTX 5060' },
  { id: 142, name: 'FutureTech Forge Office', price: 737.99, gpu: null },
  { id: 145, name: 'FutureTech Forge Elite', price: 2477.99, gpu: 'RTX 5080' },
];

describe('DesktopShowcaseComponent', () => {
  let fixture: ComponentFixture<DesktopShowcaseComponent>;
  let backend: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [DesktopShowcaseComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DesktopShowcaseComponent);
    fixture.detectChanges();
  });

  afterEach(() => vi.useRealTimers());

  function answerWithDesktops(): void {
    backend.expectOne((r) => r.url === '/api/products' && r.params.get('category') === 'desktops').flush({
      content: DESKTOPS.map((d) => ({ id: d.id, name: d.name, price: d.price })),
      page: 0, size: 12, totalElements: 3, totalPages: 1,
    });
    for (const d of DESKTOPS) {
      backend.expectOne(`/api/products/${d.id}`).flush({
        id: d.id, name: d.name, price: d.price, description: `${d.name} tagline. More text.`,
        specs: { cpuModel: 'AMD Ryzen 5 7600', gpuModel: d.gpu, ramGb: 32, storageGb: 2000 },
      });
    }
    fixture.detectChanges();
  }

  function shownName(): string | undefined {
    return (fixture.nativeElement as HTMLElement).querySelector('.slide h3')?.textContent?.trim();
  }

  it('shows the cheapest desktop first, with its specs and price', () => {
    answerWithDesktops();

    expect(shownName()).toBe('FutureTech Forge Office');
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('AMD Ryzen 5 7600');
    expect(text).toContain('2 TB SSD');
    expect(text).toContain('$737.99');
    expect(text).not.toContain('developer_board');   // no GPU line for a desktop without one
  });

  it('moves on by itself every few seconds, and wraps around', () => {
    answerWithDesktops();

    vi.advanceTimersByTime(SLIDE_SECONDS * 1000);
    fixture.detectChanges();
    expect(shownName()).toBe('FutureTech Forge Gamer');

    vi.advanceTimersByTime(2 * SLIDE_SECONDS * 1000);
    fixture.detectChanges();
    expect(shownName()).toBe('FutureTech Forge Office');
  });

  it('stays put while paused (mouse or keyboard focus on it)', () => {
    answerWithDesktops();
    fixture.componentInstance.paused.set(true);

    vi.advanceTimersByTime(3 * SLIDE_SECONDS * 1000);
    fixture.detectChanges();

    expect(shownName()).toBe('FutureTech Forge Office');
  });

  it('the arrows go both ways', () => {
    answerWithDesktops();

    fixture.componentInstance.previous();
    fixture.detectChanges();
    expect(shownName()).toBe('FutureTech Forge Elite');

    fixture.componentInstance.next();
    fixture.detectChanges();
    expect(shownName()).toBe('FutureTech Forge Office');
  });

  it('when loading fails, nothing is shown (it is decoration)', () => {
    backend.expectOne((r) => r.url === '/api/products').flush(null, { status: 500, statusText: 'Error' });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.showcase')).toBeNull();
  });
});
