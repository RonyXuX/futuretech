import { DOCUMENT } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AppComponent } from '../../app.component';
import { memoryStorage } from '../../testing/memory-storage';
import { MODE_KEY, ThemeService } from './theme.service';

@Component({ template: '' })
class EmptyPage {}

describe('theme switch (store green / ForgeAI orange)', () => {
  let html: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideRouter([
        { path: '', component: EmptyPage },
        { path: 'build', component: EmptyPage, data: { theme: 'forge' } },
        { path: 'forge', data: { theme: 'forge' }, children: [{ path: 'recommend', component: EmptyPage }] },
      ])],
    });
    html = TestBed.inject(DOCUMENT).documentElement;
    html.classList.remove('theme-forge');
  });

  async function go(url: string): Promise<void> {
    const fixture = TestBed.createComponent(AppComponent);
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('the store pages use the green store look', async () => {
    await go('/');
    expect(html.classList.contains('theme-forge')).toBe(false);
    expect(TestBed.inject(ThemeService).current()).toBe('store');
  });

  it('a ForgeAI page switches the whole site to the orange look', async () => {
    await go('/build');
    expect(html.classList.contains('theme-forge')).toBe(true);
  });

  it('leaving ForgeAI switches back', async () => {
    await go('/build');
    await TestBed.inject(Router).navigateByUrl('/');
    TestBed.tick();
    expect(html.classList.contains('theme-forge')).toBe(false);
  });

  it('a child page inherits the look from its parent route', async () => {
    await go('/forge/recommend');
    expect(html.classList.contains('theme-forge')).toBe(true);
  });
});

describe('light / dark mode', () => {
  let html: HTMLElement;
  let deviceIsLight: boolean;
  let deviceListener: ((event: { matches: boolean }) => void) | undefined;

  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    deviceIsLight = false;
    deviceListener = undefined;
    // jsdom has no matchMedia: a fake device setting that the test can switch
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({
        get matches() {
          return deviceIsLight;
        },
        addEventListener: (_: string, listener: (event: { matches: boolean }) => void) => (deviceListener = listener),
        // Material's breakpoint observer (top bar) uses the older API
        addListener: () => undefined,
        removeListener: () => undefined,
      }),
    });
    TestBed.configureTestingModule({ imports: [AppComponent], providers: [provideRouter([])] });
    html = TestBed.inject(DOCUMENT).documentElement;
    html.classList.remove('theme-light');
  });

  afterEach(() => {
    Reflect.deleteProperty(window, 'matchMedia');
    vi.unstubAllGlobals();
  });

  function service(): ThemeService {
    const theme = TestBed.inject(ThemeService);
    TestBed.tick();
    return theme;
  }

  it('starts dark when the device is dark', () => {
    expect(service().mode()).toBe('dark');
    expect(html.classList.contains('theme-light')).toBe(false);
  });

  it('starts light when the device is light', () => {
    deviceIsLight = true;
    expect(service().mode()).toBe('light');
    expect(html.classList.contains('theme-light')).toBe(true);
  });

  it('a saved choice wins over the device', () => {
    deviceIsLight = true;
    localStorage.setItem(MODE_KEY, 'dark');
    expect(service().mode()).toBe('dark');
  });

  it('toggling switches the class and remembers the choice', () => {
    const theme = service();
    theme.toggleMode();
    TestBed.tick();
    expect(html.classList.contains('theme-light')).toBe(true);
    expect(localStorage.getItem(MODE_KEY)).toBe('light');

    theme.toggleMode();
    TestBed.tick();
    expect(html.classList.contains('theme-light')).toBe(false);
    expect(localStorage.getItem(MODE_KEY)).toBe('dark');
  });

  it('follows the device switching only until the user has chosen', () => {
    const theme = service();
    deviceListener?.({ matches: true });
    expect(theme.mode()).toBe('light');

    theme.toggleMode(); // back to dark, now a choice
    deviceListener?.({ matches: true });
    expect(theme.mode()).toBe('dark');
  });

  it('the sun/moon button in the top bar toggles, and its label says what it will do', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.mode-toggle')!;
    expect(button.getAttribute('aria-label')).toBe('Switch to light mode');

    button.click();
    fixture.detectChanges();
    expect(html.classList.contains('theme-light')).toBe(true);
    expect(button.getAttribute('aria-label')).toBe('Switch to dark mode');
  });
});
