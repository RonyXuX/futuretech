import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app.component';
import { AuthService } from './core/auth/auth.service';
import { authResponse } from './testing/auth-fixtures';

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
    expect(forge?.getAttribute('href')).toBe('/build');
    expect(forge?.querySelector('img')?.getAttribute('src')).toBe('images/forgeai-logo-64.png');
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
});
