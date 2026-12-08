import { CurrencyPipe, TitleCasePipe } from '@angular/common';
import { Component, inject, input, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { ForgeModelService } from '../../core/api/forge-model.service';
import { AddToCartService } from '../../core/cart/add-to-cart.service';
import { isApiError } from '../../core/errors/api-error';
import { ForgeModelDetail, ForgeModelSummary, FORGEAI_MODELS } from '../../core/models/forge-model';
import { slotLabel } from '../forge/part-slots';
import { PageResponse } from '../../core/models/page';
import { SkeletonComponent } from '../../shared/skeleton.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';


type ModelsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; page: PageResponse<ForgeModelSummary> };

/** Builds customers made with ForgeAI and shared, newest first. Shown by the shop for that tab. */
@Component({
  selector: 'app-forge-models',
  imports: [EmptyStateComponent, SkeletonComponent, CurrencyPipe, TitleCasePipe, RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './forge-models.component.html',
  styleUrl: './forge-models.component.scss',
})
export class ForgeModelsComponent {
  private readonly forgeModelService = inject(ForgeModelService);
  private readonly cart = inject(AddToCartService);

  /** 0-based, from the shop's ?page= */
  readonly page = input(0);

  readonly state = toSignal(
    toObservable(this.page).pipe(
      switchMap((page) => this.forgeModelService.list(page).pipe(
        map((result): ModelsState => ({ status: 'ready', page: result })),
        catchError((error: unknown) => of<ModelsState>({
          status: 'error',
          message: isApiError(error) ? error.message : "Couldn't load the ForgeAI models. Please try again.",
        })),
        startWith<ModelsState>({ status: 'loading' }),
      )),
    ),
    { initialValue: { status: 'loading' } as ModelsState },
  );

  /** The parts of the models whose "See parts" is open, loaded the first time it opens. */
  readonly details = signal<Record<number, ForgeModelDetail>>({});
  readonly open = signal<Set<number>>(new Set());
  readonly slotLabel = slotLabel;

  toggleParts(model: ForgeModelSummary): void {
    if (this.open().has(model.id)) {
      this.setOpen(model.id, false);
      return;
    }
    this.setOpen(model.id, true);
    if (!this.details()[model.id]) {
      this.forgeModelService.get(model.id).subscribe({
        next: (detail) => this.details.update((all) => ({ ...all, [model.id]: detail })),
        // the pop-up already said what went wrong; fold the list again instead of "Loading parts…" forever
        error: () => this.setOpen(model.id, false),
      });
    }
  }

  addAllToCart(model: ForgeModelSummary): void {
    const loaded = this.details()[model.id];
    if (loaded) {
      this.cart.addBuild(loaded.items);
      return;
    }
    this.forgeModelService.get(model.id).subscribe({
      next: (detail) => {
        this.details.update((all) => ({ ...all, [model.id]: detail }));
        this.cart.addBuild(detail.items);
      },
      error: () => undefined,   // errorInterceptor showed the message
    });
  }

  private setOpen(id: number, open: boolean): void {
    this.open.update((ids) => {
      const next = new Set(ids);
      if (open) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  pageParams(page: number) {
    return { category: FORGEAI_MODELS, page: page === 0 ? null : page };
  }
}
