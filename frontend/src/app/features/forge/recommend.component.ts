import { CurrencyPipe } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { filter, finalize, interval, Observable, of, Subscription } from 'rxjs';
import { AiQuotaService, quotaText } from '../../core/api/ai-quota.service';
import { ForgeService } from '../../core/api/forge.service';
import { AuthService } from '../../core/auth/auth.service';
import { AddToCartService } from '../../core/cart/add-to-cart.service';
import { isApiError } from '../../core/errors/api-error';
import { RecommendationResponse, RecommendedLine, USE_CASES, UseCase } from '../../core/models/forge';
import { confirmAction } from '../../shared/confirm-dialog.component';
import { showFieldErrors } from '../auth/auth-errors';
import { productIcon } from '../shop/product-icon';
import { BuildDraftService, toBuildPart } from './build-draft.service';
import { slotLabel } from './part-slots';
import { saveBuild } from './save-build-dialog.component';
import { fromTradeOffs, SOURCE_TEXT, Swap, SwapListComponent } from './swap-list.component';

export const MAX_WISHES = 500;

/** The answer as shown: parts change when a trade-off is applied. */
interface Shown {
  response: RecommendationResponse;
  useCase: UseCase;
  parts: RecommendedLine[];
  swaps: Swap[];
  applied: boolean;
}

interface Asked {
  budget: number | null;
  useCase: UseCase | null;
  preferences: string;
}

/**
 * The last question and answer, in memory while the app is open (not saved anywhere). Each answer costs an
 * AI request and about a minute, so opening a part's product page and coming Back must not lose it.
 * ownerId: someone else logging in on this browser starts with an empty page.
 */
@Injectable({ providedIn: 'root' })
export class LastRecommendation {
  ownerId: number | undefined;
  asked: Asked | null = null;
  readonly shown = signal<Shown | null>(null);
}

/**
 * /forge: ForgeAI's front door. The customer gives a budget, a use case and optional wishes; the AI picks one
 * build from our catalog, the rule engine checks it, and checked trade-offs come with it.
 * Open to guests, but asking needs an account (every request is an AI call, 10 per hour).
 */
@Component({
  selector: 'app-recommend',
  imports: [CurrencyPipe, ReactiveFormsModule, RouterLink, MatButtonModule, MatIconModule, MatProgressSpinnerModule,
    SwapListComponent],
  templateUrl: './recommend.component.html',
  styleUrl: './recommend.component.scss',
})
export class RecommendComponent {
  private readonly forgeService = inject(ForgeService);
  private readonly draft = inject(BuildDraftService);
  private readonly addToCart = inject(AddToCartService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly last = inject(LastRecommendation);
  private readonly aiQuota = inject(AiQuotaService);
  readonly auth = inject(AuthService);

  /** Requests left this hour (shared with the builder's "Ask ForgeAI"); null = not known. */
  readonly quota = this.aiQuota.current;
  readonly quotaText = quotaText;
  readonly usedUp = computed(() => this.quota()?.remaining === 0);

  readonly useCases = USE_CASES;
  readonly maxWishes = MAX_WISHES;
  readonly productIcon = productIcon;
  readonly slotLabel = slotLabel;
  readonly sourceText = SOURCE_TEXT;

  readonly form = new FormGroup({
    budget: new FormControl<number | null>(null, [Validators.required, Validators.min(1), Validators.max(20000)]),
    useCase: new FormControl<UseCase | null>(null, Validators.required),
    preferences: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(MAX_WISHES)] }),
  });

  readonly busy = signal(false);
  readonly seconds = signal(0);
  readonly error = signal<{ message: string; problems: string[] } | null>(null);
  readonly shown = this.last.shown;
  readonly total = computed(() => this.shown()?.parts.reduce((sum, p) => sum + p.lineTotal, 0) ?? 0);

  private clock?: Subscription;

  constructor() {
    // on opening the page, and again right after logging in
    effect(() => {
      if (this.auth.isLoggedIn()) {
        untracked(() => this.aiQuota.refresh());
      }
    });
    if (this.last.ownerId !== this.auth.user()?.id) {
      this.last.asked = null;
      this.last.shown.set(null);
    }
    if (this.last.asked) {
      this.form.setValue(this.last.asked);
    }
  }

  pickUseCase(useCase: UseCase): void {
    this.form.controls.useCase.setValue(useCase);
  }

  /** Enter sends (like a chat); Shift+Enter makes a new line. */
  onWishesEnter(event: Event): void {
    const key = event as KeyboardEvent;
    // isComposing: Enter that confirms a word in an input method (e.g. Arabic or Chinese keyboards) is not "send"
    if (key.shiftKey || key.isComposing) {
      return;
    }
    event.preventDefault();
    if (this.auth.isLoggedIn()) {
      this.ask();
    }
  }

  ask(): void {
    if (this.busy() || this.usedUp()) {
      return;   // Enter while ForgeAI is still working (or with no requests left) sends nothing
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { budget, useCase, preferences } = this.form.getRawValue();
    const wishes = preferences.trim();
    // the wishes box empties once sent, like a chat; the wishes come back if the request fails
    this.form.controls.preferences.setValue('');
    this.last.asked = { budget, useCase, preferences: '' };
    this.last.ownerId = this.auth.user()?.id;
    this.busy.set(true);
    this.error.set(null);
    this.shown.set(null);
    this.startClock();
    this.forgeService.recommend({ budget: budget!, useCase: useCase!, preferences: wishes || undefined }).pipe(
      finalize(() => {
        this.busy.set(false);
        this.clock?.unsubscribe();
        this.aiQuota.refresh();   // one fewer left (also after a 429 or a failed answer: the try still counted)
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (response) => this.shown.set({ response, useCase: useCase!, parts: response.build.items,
        swaps: fromTradeOffs(response.tradeOffs), applied: false }),
      error: (error: unknown) => {
        this.form.controls.preferences.setValue(preferences);
        this.last.asked = { budget, useCase, preferences };
        if (!showFieldErrors(error, this.form)) {
          this.error.set(recommendError(error));
        }
      },
    });
  }

  /**
   * Swaps the part in the shown build. The other trade-offs were checked against the build as it was,
   * so they are cleared (like the builder does).
   */
  apply(swap: Swap): void {
    this.shown.update((s) => s && {
      ...s,
      applied: true,
      swaps: [],
      parts: s.parts.map((p) => p.productId !== swap.replace.productId ? p : {
        productId: swap.with.productId, sku: '', name: swap.with.name, productType: swap.with.productType,
        quantity: p.quantity, unitPrice: swap.with.price, lineTotal: swap.with.price * p.quantity,
      }),
    });
  }

  openInBuilder(): void {
    const shown = this.shown();
    if (!shown) {
      return;
    }
    this.askToReplaceDraft().pipe(filter((yes) => yes === true)).subscribe(() => {
      this.draft.replaceAll(shown.parts.map(toBuildPart));
      this.draft.forgetSaved();
      void this.router.navigateByUrl('/build');
    });
  }

  addAllToCart(): void {
    this.addToCart.addParts((this.shown()?.parts ?? []).map((p) => ({
      product: { productId: p.productId, name: p.name, brand: '', productType: p.productType, imageUrl: null,
        price: p.unitPrice },
      quantity: p.quantity,
    })));
  }

  save(): void {
    const shown = this.shown();
    if (!shown) {
      return;
    }
    saveBuild(this.dialog, {
      opened: null,
      items: shown.parts.map((p) => ({ productId: p.productId, quantity: p.quantity })),
      // the AI's build passed the rule engine, and each trade-off was checked before it was offered
      shareable: true,
      suggested: { name: shown.response.build.name, useCase: shown.useCase, source: 'AI' },
    }).pipe(filter((saved) => !!saved)).subscribe((saved) => {
      this.snackBar.open(`"${saved.name}" saved. Find it in My builds, on the builder page.`, 'Open builder',
        { duration: 6000 }).onAction().subscribe(() => void this.router.navigateByUrl('/build'));
    });
  }

  private askToReplaceDraft(): Observable<boolean | undefined> {
    if (!this.draft.hasUnsavedChanges()) {
      return of(true);
    }
    return confirmAction(this.dialog, {
      title: 'Replace the parts in your builder?',
      message: 'Your builder has parts that are not saved. Opening this build replaces them.',
      confirm: 'Replace them',
      cancel: 'Keep my parts',
    });
  }

  private startClock(): void {
    this.seconds.set(0);
    this.clock?.unsubscribe();
    this.clock = interval(1000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.seconds.update((s) => s + 1));
  }
}

export function recommendError(error: unknown): { message: string; problems: string[] } {
  if (!isApiError(error)) {
    return { message: 'Something went wrong. Please try again.', problems: [] };
  }
  switch (error.status) {
    case 429: {
      const minutes = Math.max(1, Math.ceil((error.retryAfterSeconds ?? 3600) / 60));
      return { message: `You've used your ForgeAI requests for this hour. Try again in ${minutes} min, or build it yourself in the builder.`, problems: [] };
    }
    case 503:
      return { message: 'ForgeAI is unavailable right now. Please try again in a few minutes, or build it yourself in the builder.', problems: [] };
    default:
      return { message: error.message, problems: error.problems };
  }
}
