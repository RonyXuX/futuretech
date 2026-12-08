import { CurrencyPipe } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AdviceResponse, PartInfo, TradeOff } from '../../core/models/forge';

/** One swap to show, whichever endpoint found it. priceChange < 0 saves money. */
export interface Swap {
  label: string;
  upgrade: boolean;
  replace: PartInfo;
  with: PartInfo;
  quantity: number;
  priceChange: number;
  scoreChange: number;
  reason: string;
}

/** The AI's trade-offs (/advise and /recommend) in the shape the list shows. */
export function fromTradeOffs(tradeOffs: TradeOff[]): Swap[] {
  return tradeOffs.map((t) => ({ label: t.kind === 'SAVE' ? 'Save' : 'Upgrade', upgrade: t.kind === 'UPGRADE',
    replace: t.replace, with: t.with, quantity: t.quantity, priceChange: t.priceChange, scoreChange: t.scoreChange,
    reason: t.reason }));
}

/** Who found the trade-offs (/advise and /recommend), in words. */
export const SOURCE_TEXT: Record<AdviceResponse['source'], string> = {
  AI: 'Suggested by ForgeAI and checked by our compatibility rules.',
  AI_AND_RULES: 'From ForgeAI, topped up by our optimizer. All checked by our compatibility rules.',
  RULES: "ForgeAI couldn't help right now, so these come from our optimizer.",
};

/** Swap cards with an "Apply" button: used by the builder's "Improve this build" and the recommendation page. */
@Component({
  selector: 'app-swap-list',
  imports: [CurrencyPipe, MatButtonModule, MatIconModule],
  templateUrl: './swap-list.component.html',
  styleUrl: './swap-list.component.scss',
})
export class SwapListComponent {
  readonly swaps = input.required<Swap[]>();
  readonly apply = output<Swap>();
}
