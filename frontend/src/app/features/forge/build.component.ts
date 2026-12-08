import { CurrencyPipe } from '@angular/common';
import { Component, computed, effect, inject, input, untracked, viewChild } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, filter, map, of, scan, startWith, switchMap } from 'rxjs';
import { ForgeModelService } from '../../core/api/forge-model.service';
import { ForgeService } from '../../core/api/forge.service';
import { ProductService } from '../../core/api/product.service';
import { AuthService } from '../../core/auth/auth.service';
import { AddToCartService } from '../../core/cart/add-to-cart.service';
import { toCartProduct } from '../../core/cart/cart.service';
import { CompatibilityReport } from '../../core/models/forge';
import { ForgeModelDetail } from '../../core/models/forge-model';
import { confirmAction } from '../../shared/confirm-dialog.component';
import { BuildDraftService, BuildPart, ChooseResult, MAX_QUANTITY, toBuildPart } from './build-draft.service';
import { BuildImproveComponent } from './build-improve.component';
import { MyBuildsComponent } from './my-builds.component';
import { PART_SLOTS, PartSlot, slotLabel } from './part-slots';
import { pickPart } from './part-picker.component';
import { RULE_CHECKS, ruleStates, RuleState } from './rule-checks';
import { saveBuild } from './save-build-dialog.component';

/** report = the last answer, kept on screen while the next check runs (no flicker). */
interface CheckState {
  checking: boolean;
  failed: boolean;
  report: CompatibilityReport | null;
}

/**
 * /build: the manual ForgeAI builder (open to guests). Pick parts per slot; after every change the
 * rule engine (POST /api/forge/check, plain Java) checks the whole build.
 * ?add=<productId> (product page) adds one part; ?model=<id> (shop's ForgeAI Models) opens a shared build.
 */
@Component({
  selector: 'app-build',
  imports: [CurrencyPipe, RouterLink, MatButtonModule, MatIconModule, BuildImproveComponent, MyBuildsComponent],
  templateUrl: './build.component.html',
  styleUrl: './build.component.scss',
})
export class BuildComponent {
  private readonly forgeService = inject(ForgeService);
  private readonly productService = inject(ProductService);
  private readonly forgeModelService = inject(ForgeModelService);
  private readonly addToCart = inject(AddToCartService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);
  readonly draft = inject(BuildDraftService);
  readonly auth = inject(AuthService);
  private readonly myBuilds = viewChild(MyBuildsComponent);

  readonly slots = PART_SLOTS;
  readonly slotLabel = slotLabel;
  readonly maxQuantity = MAX_QUANTITY;
  readonly ruleChecks = RULE_CHECKS;
  readonly ruleStateIcon: Record<RuleState, string> = {
    waiting: 'radio_button_unchecked', ok: 'check_circle', warning: 'warning', error: 'cancel',
  };
  readonly ruleStateText: Record<RuleState, string> = {
    waiting: 'Waiting for parts', ok: 'Passed', warning: 'Warning', error: 'Problem',
  };

  readonly add = input<string>();
  readonly model = input<string>();

  /** A short pause after a change, so quick clicks (+ + +) are checked once; switchMap drops older answers. */
  readonly check = toSignal(
    toObservable(this.draft.items).pipe(
      debounceTime(250),
      switchMap((items) => this.forgeService.check(items).pipe(
        map((report): Partial<CheckState> => ({ checking: false, failed: false, report })),
        catchError(() => of<Partial<CheckState>>({ checking: false, failed: true, report: null })),
        startWith<Partial<CheckState>>({ checking: true }),
      )),
      scan((shown: CheckState, next: Partial<CheckState>): CheckState => ({ ...shown, ...next }),
        { checking: true, failed: false, report: null }),
    ),
    { initialValue: { checking: true, failed: false, report: null } },
  );

  readonly report = computed(() => this.check().report);

  private readonly errorIds = computed(() => new Set(this.report()?.errors.flatMap((i) => i.productIds) ?? []));
  private readonly warningIds = computed(() => new Set(this.report()?.warnings.flatMap((i) => i.productIds) ?? []));

  private readonly types = computed(() => new Set(this.draft.parts().map((part) => part.productType)));

  readonly ruleStateList = computed(() => ruleStates(this.types(), this.report()));

  /** Slots filled out of those needed (7 when the CPU's built-in graphics make the GPU optional). */
  readonly progress = computed(() => {
    const filled = this.slots.filter((slot) => this.types().has(slot.type)).length;
    const needed = this.slots.filter((slot) => !this.isOptional(slot)).length;
    const complete = this.report()?.complete === true && !this.draft.isEmpty();
    return {
      filled,
      needed,
      complete,
      percent: complete ? 100 : Math.round((Math.min(filled, needed) / needed) * 100),
      text: complete ? 'All parts chosen' : `${filled} of ${needed} parts chosen`,
    };
  });

  constructor() {
    effect(() => {
      const id = Number(this.add());
      if (id > 0) {
        untracked(() => this.addFromUrl(id));
      }
    });
    effect(() => {
      const id = Number(this.model());
      if (id > 0) {
        untracked(() => this.openModel(id));
      }
    });
  }

  partsIn(slot: PartSlot): BuildPart[] {
    return this.draft.parts().filter((p) => p.productType === slot.type);
  }

  isMissing(slot: PartSlot): boolean {
    return this.report()?.missingParts.includes(slot.type) ?? false;
  }

  /** Only the GPU can be left out: the rule engine stops asking for it when the CPU has built-in graphics. */
  isOptional(slot: PartSlot): boolean {
    return slot.type === 'GPU' && !!this.report() && this.types().has('CPU') && !this.types().has('GPU')
      && !this.isMissing(slot);
  }

  hasError(part: BuildPart): boolean {
    return this.errorIds().has(part.productId);
  }

  hasWarning(part: BuildPart): boolean {
    return !this.hasError(part) && this.warningIds().has(part.productId);
  }

  choose(slot: PartSlot): void {
    pickPart(this.dialog, slot).pipe(filter((p) => !!p)).subscribe((product) => {
      this.tell(this.draft.choose(toCartProduct(product)), product.name);
    });
  }

  changeQuantity(part: BuildPart, by: number): void {
    this.draft.setQuantity(part.productId, part.quantity + by);
  }

  clear(): void {
    confirmAction(this.dialog, {
      title: 'Clear this build?', message: 'Every part is taken out of the builder.', confirm: 'Clear build',
      cancel: 'Keep it',
    }).pipe(filter((yes) => yes === true)).subscribe(() => this.draft.clear());
  }

  save(): void {
    const report = this.report();
    saveBuild(this.dialog, {
      opened: this.draft.opened(),
      items: this.draft.items(),
      shareable: !!report && report.compatible && report.complete,
    }).pipe(filter((saved) => !!saved)).subscribe((saved) => {
      this.draft.markSaved({ id: saved.id, name: saved.name, useCase: saved.useCase, visibility: saved.visibility });
      this.myBuilds()?.reload();
      const where = saved.visibility === 'PRIVATE' ? 'in My builds' : "in My builds and the shop's ForgeAI Models";
      this.snackBar.open(`"${saved.name}" saved ${where}.`, 'OK', { duration: 5000 });
    });
  }

  addAllToCart(): void {
    this.addToCart.addParts(this.draft.parts().map((p) => ({ product: p, quantity: p.quantity })));
  }

  /** From the product page's "Add to ForgeAI build". */
  private addFromUrl(id: number): void {
    this.forgetQueryParams();
    this.productService.getProduct(id).subscribe({
      next: (product) => this.tell(this.draft.choose(toCartProduct(product)), product.name),
      error: () => this.snackBar.open("That part couldn't be added: it is no longer sold.", 'OK', { duration: 5000 }),
    });
  }

  /** From the shop's ForgeAI Models: "Open in builder" copies the shared build into the draft. */
  private openModel(id: number): void {
    this.forgetQueryParams();
    this.forgeModelService.get(id).subscribe({
      next: (model) => {
        if (this.draft.isEmpty()) {
          this.loadModel(model);
          return;
        }
        confirmAction(this.dialog, {
          title: `Open "${model.name}"?`,
          message: 'It replaces the parts in your builder now.',
          confirm: 'Replace my parts',
          cancel: 'Keep my parts',
        }).pipe(filter((yes) => yes === true)).subscribe(() => this.loadModel(model));
      },
      error: () => undefined,   // errorInterceptor showed the message (e.g. the model is no longer shared)
    });
  }

  private loadModel(model: ForgeModelDetail): void {
    const sold = model.items.filter((l) => l.available);
    this.draft.replaceAll(sold.map(toBuildPart));
    this.draft.forgetSaved();   // someone else's build: saving it makes a new build of your own
    const skipped = model.items.length - sold.length;
    this.snackBar.open(skipped === 0 ? `"${model.name}" is in your builder. Change anything you like.`
      : `"${model.name}" is in your builder, without ${skipped} part(s) that are no longer sold.`, 'OK', { duration: 6000 });
  }

  /** So a reload doesn't add the part (or open the model) a second time. */
  private forgetQueryParams(): void {
    void this.router.navigate([], { queryParams: { add: null, model: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  private tell(result: ChooseResult, name: string): void {
    const messages: Record<ChooseResult, string> = {
      added: `${name} added to your build.`,
      replaced: `${name} swapped in.`,
      more: `One more ${name}.`,
      full: `Your build can't take more of that (at most ${MAX_QUANTITY} of one part).`,
      'not-a-part': `${name} isn't a PC part, so it can't go in a build.`,
    };
    this.snackBar.open(messages[result], 'OK', { duration: 4000 });
  }
}
