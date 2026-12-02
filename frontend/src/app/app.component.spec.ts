import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppComponent, COMPUTERS, EXTRAS, PC_PARTS } from './app.component';

describe('AppComponent (layout)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideRouter([])],
    });
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the FutureTech brand, the main links and the ForgeAI entry with its logo', () => {
    const page = render();

    expect(page.querySelector('.brand')?.textContent?.trim()).toBe('FutureTech');
    const links = Array.from(page.querySelectorAll('.links a, .links button')).map((e) => e.textContent?.trim());
    expect(links).toEqual(['Shop', 'Computers expand_more', 'PC Parts expand_more', 'Peripherals', 'Accessories']);
    const forge = page.querySelector<HTMLAnchorElement>('.forge-link');
    expect(forge?.getAttribute('href')).toBe('/build');
    expect(forge?.querySelector('img')?.getAttribute('src')).toBe('images/forgeai-logo-64.png');
  });

  it('category links open the shop with ?category, on page 1', () => {
    const page = render();

    const peripherals = Array.from(page.querySelectorAll<HTMLAnchorElement>('.links a'))
      .find((a) => a.textContent?.trim() === 'Peripherals');
    expect(peripherals?.getAttribute('href')).toBe('/shop?category=peripherals#shop');
  });

  it('every category of the shop is reachable from the menu, once', () => {
    const slugs = [...COMPUTERS, ...PC_PARTS, ...EXTRAS].map((l) => l.slug);
    expect(slugs).toHaveLength(12);
    expect(new Set(slugs).size).toBe(12);
  });
});
