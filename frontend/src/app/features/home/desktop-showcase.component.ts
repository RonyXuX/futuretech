import { CurrencyPipe, DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, interval, map, of, switchMap } from 'rxjs';
import { ProductService } from '../../core/api/product.service';
import { ComputerSpecs, ProductDetail } from '../../core/models/product';

export const SLIDE_SECONDS = 5;

/**
 * A slideshow of our own FutureTech Forge desktops (the DESKTOP products), cheapest first.
 * Decoration on the home page: if loading fails, it simply isn't shown (no error pop-up).
 */
@Component({
  selector: 'app-desktop-showcase',
  imports: [CurrencyPipe, RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './desktop-showcase.component.html',
  styleUrl: './desktop-showcase.component.scss',
})
export class DesktopShowcaseComponent {
  private readonly productService = inject(ProductService);
  private readonly reducedMotion =
    inject(DOCUMENT).defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  readonly desktops = toSignal(
    this.productService.searchProducts({ category: 'desktops', size: 12 }).pipe(
      switchMap((page) => page.content.length === 0
        ? of([])
        : forkJoin(page.content.map((p) =>
            this.productService.getProduct<ComputerSpecs>(p.id, { showErrorsMyself: true })))),
      map((desktops) => [...desktops].sort((a, b) => a.price - b.price)),
      catchError(() => of<ProductDetail<ComputerSpecs>[]>([])),
    ),
    { initialValue: [] as ProductDetail<ComputerSpecs>[] },
  );

  readonly index = signal(0);
  /** Paused while the mouse or keyboard focus is on the slideshow, so nobody is reading a moving slide. */
  readonly paused = signal(false);
  readonly current = computed(() => this.desktops()[this.index()] ?? null);
  readonly shown = computed(() => {
    const desktop = this.current();
    return desktop ? [desktop] : [];
  });

  constructor() {
    if (!this.reducedMotion) {
      interval(SLIDE_SECONDS * 1000)
        .pipe(takeUntilDestroyed())
        .subscribe(() => {
          if (!this.paused()) {
            this.next();
          }
        });
    }
  }

  next(): void {
    this.go(this.index() + 1);
  }

  previous(): void {
    this.go(this.index() - 1);
  }

  go(index: number): void {
    const count = this.desktops().length;
    if (count > 0) {
      this.index.set((index + count) % count);
    }
  }

  /** "Quiet everyday desktop for office work. AMD Ryzen…" -> its first sentence, as a tagline. */
  tagline(desktop: ProductDetail<ComputerSpecs>): string {
    return desktop.description?.split('. ')[0]?.replace(/\.$/, '') ?? '';
  }

  storage(gb: number): string {
    return gb >= 1000 ? `${gb / 1000} TB` : `${gb} GB`;
  }
}
