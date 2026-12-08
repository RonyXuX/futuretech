import { CurrencyPipe } from '@angular/common';
import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { finalize, Observable } from 'rxjs';
import { AiQuotaService, quotaText } from '../../core/api/ai-quota.service';
import { ForgeService } from '../../core/api/forge.service';
import { AuthService } from '../../core/auth/auth.service';
import { isApiError } from '../../core/errors/api-error';
import { AdviceResponse, ImproveRequest, OptimizeResponse, PartInfo, USE_CASES, UseCase } from '../../core/models/forge';
import { BuildDraftService, toBuildPart } from './build-draft.service';
import { fromTradeOffs, SOURCE_TEXT, Swap, SwapListComponent } from './swap-list.component';

const OPTIMIZE_LABELS = { SAME_PERFORMANCE: 'Same performance', SMALL_CUT: 'Small cut, big saving', WORTH_UPGRADE: 'Worth the upgrade' };

export function fromOptimize(response: OptimizeResponse): Swap[] {
  return response.suggestions.map((s) => ({ label: OPTIMIZE_LABELS[s.kind], upgrade: s.kind === 'WORTH_UPGRADE',
    replace: s.replace, with: s.with, quantity: s.quantity, priceChange: -s.saving, scoreChange: s.scoreChange,
    reason: s.reason }));
}

interface Result {
  from: 'optimize' | 'advise';
  swaps: Swap[];
  note: string;
  /** /optimize only: every good swap at once, checked together */
  all: { saving: number; parts: { productId: number; name: string; productType: PartInfo['productType']; quantity: number; unitPrice: number }[] } | null;
}

/**
 * "Improve this build" under the builder's slots: Optimize (plain Java, guests too) and Ask ForgeAI (logged-in,
 * the AI checked by the rules). Applying a swap changes the build, so the old suggestions are cleared:
 * they were checked against the build as it was.
 */
@Component({
  selector: 'app-build-improve',
  imports: [CurrencyPipe, ReactiveFormsModule, RouterLink, MatButtonModule, MatIconModule, MatProgressSpinnerModule,
    SwapListComponent],
  templateUrl: './build-improve.component.html',
  styleUrl: './build-improve.component.scss',
})
export class BuildImproveComponent {
  private readonly forgeService = inject(ForgeService);
  private readonly draft = inject(BuildDraftService);
  readonly auth = inject(AuthService);
  readonly router = inject(Router);
  private readonly aiQuota = inject(AiQuotaService);
  /** "Ask ForgeAI" shares the hourly requests with /forge */
  readonly quota = this.aiQuota.current;
  readonly quotaText = quotaText;

  /** The builder's verdict: improving a build with compatibility errors is refused (422). */
  readonly hasErrors = input(false);

  readonly useCases = USE_CASES;
  readonly form = new FormGroup({
    useCase: new FormControl<UseCase | ''>('', { nonNullable: true }),
    budget: new FormControl<number | null>(null, { validators: [Validators.min(1), Validators.max(20000)] }),
  });

  readonly busy = signal<'optimize' | 'advise' | null>(null);
  readonly result = signal<Result | null>(null);
  readonly error = signal<{ message: string; problems: string[] } | null>(null);
  readonly applied = signal(false);

  constructor() {
    effect(() => {
      if (this.auth.isLoggedIn()) {
        untracked(() => this.aiQuota.refresh());
      }
    });
    // the build changed (a part picked or a swap applied): earlier suggestions no longer fit it
    effect(() => {
      this.draft.items();
      untracked(() => {
        this.result.set(null);
        this.error.set(null);
      });
    });
  }

  optimize(): void {
    this.run('optimize', this.forgeService.optimize(this.request()), (r: OptimizeResponse) => ({
      from: 'optimize',
      swaps: fromOptimize(r),
      note: 'Found by our optimizer (plain Java, no AI) and checked by our compatibility rules.',
      all: r.optimized && r.optimized.saving > 0 ? { saving: r.optimized.saving, parts: r.optimized.items } : null,
    }));
  }

  advise(): void {
    this.run('advise', this.forgeService.advise(this.request()), (r: AdviceResponse) => ({
      from: 'advise', swaps: fromTradeOffs(r.tradeOffs), note: SOURCE_TEXT[r.source], all: null,
    }));
  }

  apply(swap: Swap): void {
    this.draft.swap(swap.replace.productId, toBuildPart({ ...swap.with, unitPrice: swap.with.price, quantity: swap.quantity }),
      swap.quantity);
    this.applied.set(true);
  }

  applyAll(all: NonNullable<Result['all']>): void {
    this.draft.replaceAll(all.parts.map(toBuildPart));
    this.applied.set(true);
  }

  private request(): ImproveRequest {
    const { useCase, budget } = this.form.getRawValue();
    return { items: this.draft.items(), useCase: useCase || undefined, budget: budget ?? undefined };
  }

  private run<T>(kind: 'optimize' | 'advise', call: Observable<T>, toResult: (r: T) => Result): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.busy.set(kind);
    this.result.set(null);
    this.error.set(null);
    this.applied.set(false);
    call.pipe(finalize(() => {
      this.busy.set(null);
      if (kind === 'advise') {
        this.aiQuota.refresh();
      }
    })).subscribe({
      next: (response) => this.result.set(toResult(response)),
      error: (error: unknown) => this.error.set(improveError(error)),
    });
  }
}

export function improveError(error: unknown): { message: string; problems: string[] } {
  if (!isApiError(error)) {
    return { message: 'Something went wrong. Please try again.', problems: [] };
  }
  if (error.status === 429) {
    const minutes = Math.max(1, Math.ceil((error.retryAfterSeconds ?? 3600) / 60));
    return { message: `You've used your ForgeAI requests for this hour. Try again in ${minutes} min, or use Optimize (no limit).`, problems: [] };
  }
  return { message: error.message, problems: error.problems };
}
