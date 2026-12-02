import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable, signal } from '@angular/core';
import { ActivatedRouteSnapshot } from '@angular/router';

/** store: the green FutureTech look. forge: the orange ForgeAI look (styles.scss has both). */
export type Theme = 'store' | 'forge';

/**
 * Holds the current look and puts it on <html>, where Material's menus and pop-ups (drawn outside
 * the page) can see it too. AppComponent sets it after every navigation from the route's data.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  readonly current = signal<Theme>('store');

  constructor() {
    effect(() => this.document.documentElement.classList.toggle('theme-forge', this.current() === 'forge'));
  }

  set(theme: Theme): void {
    this.current.set(theme);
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
