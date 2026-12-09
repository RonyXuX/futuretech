import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable, signal } from '@angular/core';
import { ActivatedRouteSnapshot } from '@angular/router';

/** store: the green FutureTech look. forge: the orange ForgeAI look (styles.scss has both). */
export type Theme = 'store' | 'forge';

/** Dark (the original look) or light; works with both themes. */
export type Mode = 'dark' | 'light';

/** index.html reads the same key before Angular starts, so a light-mode page never flashes dark. */
export const MODE_KEY = 'futuretech.theme-mode';

/**
 * Holds the current look and puts it on <html>, where Material's menus and pop-ups (drawn outside
 * the page) can see it too. AppComponent sets the theme after every navigation from the route's data;
 * the mode follows the device setting until the user picks one with the sun/moon button.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  readonly current = signal<Theme>('store');
  readonly mode = signal<Mode>(this.savedMode() ?? this.deviceMode());

  constructor() {
    const html = this.document.documentElement;
    effect(() => html.classList.toggle('theme-forge', this.current() === 'forge'));
    effect(() => html.classList.toggle('theme-light', this.mode() === 'light'));

    // no choice made yet: follow the device when it switches (e.g. a phone's automatic dark mode at night)
    this.lightQuery()?.addEventListener('change', (event) => {
      if (!this.savedMode()) this.mode.set(event.matches ? 'light' : 'dark');
    });
  }

  set(theme: Theme): void {
    this.current.set(theme);
  }

  toggleMode(): void {
    const next: Mode = this.mode() === 'dark' ? 'light' : 'dark';
    this.mode.set(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // storage blocked (private mode): the choice still applies until the tab closes
    }
  }

  private savedMode(): Mode | null {
    try {
      const saved = localStorage.getItem(MODE_KEY);
      return saved === 'light' || saved === 'dark' ? saved : null;
    } catch {
      return null;
    }
  }

  private deviceMode(): Mode {
    return this.lightQuery()?.matches ? 'light' : 'dark';
  }

  private lightQuery(): MediaQueryList | null {
    const view = this.document.defaultView;
    return typeof view?.matchMedia === 'function' ? view.matchMedia('(prefers-color-scheme: light)') : null;
  }
}

/** The deepest route decides: { path: 'build', data: { theme: 'forge' } }. No data means the store look. */
export function themeOf(root: ActivatedRouteSnapshot): Theme {
  let route: ActivatedRouteSnapshot | null = root;
  let theme: Theme = 'store';
  while (route) {
    theme = (route.data['theme'] as Theme | undefined) ?? theme;
    route = route.firstChild;
  }
  return theme;
}
