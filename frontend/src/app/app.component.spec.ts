import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app.component';
import { AuthService } from './core/auth/auth.service';
import { authResponse, SARA } from './testing/auth-fixtures';

describe('AppComponent (layout)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('the top bar: logo, Home, Shop, About Us, Contact Us, then ForgeAI', () => {
    const page = render();

    const brand = page.querySelector('.brand');
    expect(brand?.textContent?.trim()).toBe('FutureTech');
    expect(brand?.querySelector('img')?.getAttribute('src')).toBe('images/futuretech-emblem-64.png');

    const links = Array.from(page.querySelectorAll<HTMLAnchorElement>('.links a'));
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Home', 'Shop', 'About Us', 'Contact Us']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/', '/shop', '/about', '/contact']);

    const forge = page.querySelector<HTMLAnchorElement>('.forge-link');
    expect(forge?.getAttribute('href')).toBe('/forge');
    expect(forge?.querySelector('img')?.getAttribute('src')).toBe('images/forgeai-logo-64.png');
  });

  it('the first element is "Skip to main content", which moves the focus to the page', () => {
    const page = render();
    const skip = page.firstElementChild as HTMLButtonElement;
    expect(skip.textContent?.trim()).toBe('Skip to main content');

    skip.click();
    expect(document.activeElement).toBe(page.querySelector('main'));
  });

  it('a guest sees "Log in"; once logged in, their name instead', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('.topbar .login')?.textContent?.trim()).toBe('Log in');
    expect(page.querySelector('.topbar .account')).toBeNull();

    TestBed.inject(AuthService).login({ email: 'sara.mansour@example.com', password: 'secret123' }).subscribe();
    TestBed.inject(HttpTestingController).expectOne('/api/auth/login').flush(authResponse('token'));
    fixture.detectChanges();

    expect(page.querySelector('.topbar .account')?.textContent).toContain('Sara');
    expect(page.querySelector('.topbar .login')).toBeNull();
  });

  it('the categories are not in the top bar (they are on the shop page)', () => {
    const page = render();

    expect(page.querySelector('.topbar')?.textContent).not.toContain('Processors');
    expect(page.querySelectorAll('.topbar a[href*="category="]')).toHaveLength(0);
  });

  it("an admin's menu: Admin, My profile and Log out (no orders or points)", () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    TestBed.inject(AuthService).login({ email: 'admin@example.com', password: 'secret123' }).subscribe();
    TestBed.inject(HttpTestingController).expectOne('/api/auth/login')
      .flush(authResponse('token', { ...SARA, id: 1, firstName: 'Store', role: 'ADMIN' }));
    fixture.detectChanges();

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.topbar .account')!.click();
    fixture.detectChanges();

    const menu = document.querySelector('.mat-mdc-menu-panel')!;
    const items = Array.from(menu.querySelectorAll('[mat-menu-item]')).map((i) => i.textContent!.trim());
    expect(items).toEqual([expect.stringContaining('Admin'), expect.stringContaining('My profile'),
      expect.stringContaining('Log out')]);
    expect(menu.textContent).toContain('Store admin');
    expect(menu.textContent).not.toContain('points');
  });
});
