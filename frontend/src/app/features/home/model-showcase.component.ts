import { CurrencyPipe, DOCUMENT, TitleCasePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, interval, map, of, switchMap } from 'rxjs';
import { ForgeModelService } from '../../core/api/forge-model.service';
import { BuildLine, ForgeModelDetail } from '../../core/models/forge-model';
import { ProductType } from '../../core/models/product';
import { FORGEAI_MODELS } from '../shop/forge-models.component';

export const SLIDE_SECONDS = 5;
const MAX_SLIDES = 6;

/** The parts a slide names, in this order (the case, PSU and cooler would only crowd it). */
const KEY_PARTS: { type: ProductType; icon: string }[] = [
  { type: 'CPU', icon: 'memory' },
  { type: 'GPU', icon: 'developer_board' },
  { type: 'RAM', icon: 'speed' },
  { type: 'STORAGE', icon: 'hard_drive' },
];

/**
 * A slideshow of ForgeAI models: PCs customers built with ForgeAI and shared (the newest ones).
 * Decoration on the home page: if loading fails, it simply isn't shown (no error pop-up).
 */
@Component({
  selector: 'app-model-showcase',
  imports: [CurrencyPipe, TitleCasePipe, RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './model-showcase.component.html',
  styleUrl: './model-showcase.component.scss',
})
export class ModelShowcaseComponent {
  private readonly forgeModelService = inject(ForgeModelService);
  private readonly reducedMotion =
    inject(DOCUMENT).defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  readonly shopParams = { category: FORGEAI_MODELS };

  readonly models = toSignal(
    this.forgeModelService.list(0, MAX_SLIDES).pipe(
      switchMap((page) => page.content.length === 0
        ? of([])
        : forkJoin(page.content.map((m) => this.forgeModelService.get(m.id)))),
      catchError(() => of<ForgeModelDetail[]>([])),
    ),
    { initialValue: [] as ForgeModelDetail[] },
  );

  readonly index = signal(0);
  /** Paused while the mouse or keyboard focus is on the slideshow, so nobody is reading a moving slide. */
  readonly paused = signal(false);
  readonly current = computed(() => this.models()[this.index()] ?? null);
  readonly shown = computed(() => {
    const model = this.current();
    return model ? [model] : [];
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
    const count = this.models().length;
    if (count > 0) {
      this.index.set((index + count) % count);
    }
  }

  /** The CPU, GPU, RAM and storage lines of a build, each with its icon. */
  keyParts(model: ForgeModelDetail): { icon: string; line: BuildLine }[] {
    return KEY_PARTS.flatMap(({ type, icon }) =>
      model.items.filter((line) => line.productType === type).map((line) => ({ icon, line })));
  }

  total(model: ForgeModelDetail): number {
    return model.items.filter((line) => line.available).reduce((sum, line) => sum + line.lineTotal, 0);
  }
}
