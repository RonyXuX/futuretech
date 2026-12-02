import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

export interface NavLink {
  label: string;
  slug: string;
}

// Matches the category slugs in the database (V2). Grouped so twelve categories fit in one bar.
export const COMPUTERS: NavLink[] = [
  { label: 'Laptops', slug: 'laptops' },
  { label: 'Desktops', slug: 'desktops' },
];

export const PC_PARTS: NavLink[] = [
  { label: 'Processors', slug: 'processors' },
  { label: 'Motherboards', slug: 'motherboards' },
  { label: 'Memory', slug: 'memory' },
  { label: 'Graphics Cards', slug: 'graphics-cards' },
  { label: 'Storage', slug: 'storage' },
  { label: 'Power Supplies', slug: 'power-supplies' },
  { label: 'Cases', slug: 'cases' },
  { label: 'CPU Coolers', slug: 'cpu-coolers' },
];

export const EXTRAS: NavLink[] = [
  { label: 'Peripherals', slug: 'peripherals' },
  { label: 'Accessories', slug: 'accessories' },
];

/** The layout around every page: top bar, the page itself, footer. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatToolbarModule, MatButtonModule, MatIconModule,
    MatMenuModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  readonly computers = COMPUTERS;
  readonly pcParts = PC_PARTS;
  readonly extras = EXTRAS;
  readonly allCategories = [...COMPUTERS, ...PC_PARTS, ...EXTRAS];
  readonly year = new Date().getFullYear();

  // null removes ?page, so changing category always starts on page 1
  categoryParams(slug: string) {
    return { category: slug, page: null };
  }
}
