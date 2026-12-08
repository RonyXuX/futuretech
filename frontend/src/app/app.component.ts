import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from './core/auth/auth.service';
import { CartService } from './core/cart/cart.service';
import { ThemeService, themeOf } from './core/theme/theme.service';
import type { AccountTab } from './features/account/account-dialog.component';

export interface NavLink {
  label: string;
  path: string;
}

// ForgeAI has its own button at the end of the bar; the shop's categories are on the shop page itself
export const MAIN_LINKS: NavLink[] = [
  { label: 'Home', path: '/' },
  { label: 'Shop', path: '/shop' },
  { label: 'About Us', path: '/about' },
  { label: 'Contact Us', path: '/contact' },
];

/** The layout around every page: top bar, the page itself, footer. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatToolbarModule, MatButtonModule, MatIconModule,
    MatMenuModule, MatBadgeModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  readonly router = inject(Router);
  readonly auth = inject(AuthService);
  readonly cart = inject(CartService);
  readonly theme = inject(ThemeService);
  private readonly dialog = inject(MatDialog);

  readonly mainLinks = MAIN_LINKS;
  readonly footerLinks = MAIN_LINKS.filter((link) => link.path !== '/');
  readonly year = new Date().getFullYear();

  skipToMain(main: HTMLElement): void {
    main.focus();
  }

  constructor() {
    // after every page change, the page's route data decides the look (store or ForgeAI)
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.theme.set(themeOf(this.router.routerState.snapshot.root)));
  }

  /** My account pop-up. Its code (tabs, forms) is only downloaded the first time it is opened. */
  openAccount(tab: AccountTab): void {
    void import('./features/account/account-dialog.component').then((m) => m.openAccountDialog(this.dialog, tab));
  }
}
