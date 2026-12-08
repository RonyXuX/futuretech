import { ProductType } from './product';

// Mirrors the backend DTOs in com.futuretech.dto.forge and com.futuretech.forge.Issue.

/** One part of a build as the API wants it. RAM and storage can have a quantity of 1-8, the rest 1. */
export interface BuildItem {
  productId: number;
  quantity: number;
}

export interface Issue {
  /** the rule that found it, e.g. "SOCKET", "PSU_WATTAGE" (backend forge/rules NAME) */
  rule: string;
  severity: 'ERROR' | 'WARNING';
  message: string;
  /** the parts involved, so the builder can mark them */
  productIds: number[];
}

/** POST /api/forge/check: the rule engine's answer for the parts picked so far. */
export interface CompatibilityReport {
  /** no errors (warnings are allowed) */
  compatible: boolean;
  /** every required part is chosen */
  complete: boolean;
  errors: Issue[];
  warnings: Issue[];
  /** GPU only when the CPU has no integrated graphics */
  missingParts: ProductType[];
  /** CPU + GPU + 100 W; null until a CPU is chosen */
  estimatedWattage: number | null;
  totalPrice: number;
}

/** Backend forge.ai.UseCase: tells the optimizer and the AI which parts matter most. */
export type UseCase = 'GAMING' | 'EDITING' | 'STREAMING' | 'PROGRAMMING' | 'OFFICE' | 'GENERAL';

export const USE_CASES: { value: UseCase; label: string }[] = [
  { value: 'GAMING', label: 'Gaming' },
  { value: 'EDITING', label: 'Video & photo editing' },
  { value: 'STREAMING', label: 'Gaming + streaming' },
  { value: 'PROGRAMMING', label: 'Programming' },
  { value: 'OFFICE', label: 'Office & study' },
  { value: 'GENERAL', label: 'Everyday use' },
];

/** POST /api/forge/optimize and /advise. budget only matters for upgrades (at most 10% of it more). */
export interface ImproveRequest {
  items: BuildItem[];
  useCase?: UseCase;
  budget?: number;
}

export interface PartInfo {
  productId: number;
  name: string;
  productType: ProductType;
  price: number;
  performanceScore: number | null;
}

/** /optimize (plain Java). saving is negative for WORTH_UPGRADE (the extra cost). */
export interface OptimizeSuggestion {
  kind: 'SAME_PERFORMANCE' | 'SMALL_CUT' | 'WORTH_UPGRADE';
  replace: PartInfo;
  with: PartInfo;
  quantity: number;
  saving: number;
  scoreChange: number;
  reason: string;
}

export interface OptimizeResponse {
  currentTotal: number;
  suggestions: OptimizeSuggestion[];
  /** the best swaps combined and checked together; null when nothing can be saved */
  optimized: {
    items: { productId: number; name: string; productType: ProductType; quantity: number; unitPrice: number }[];
    saving: number;
    report: CompatibilityReport;
  } | null;
}

/** /advise (the AI, checked by the rules). priceChange is negative for SAVE, positive for UPGRADE. */
export interface TradeOff {
  kind: 'SAVE' | 'UPGRADE';
  replace: PartInfo;
  with: PartInfo;
  quantity: number;
  priceChange: number;
  scoreChange: number;
  reason: string;
}

export interface AdviceResponse {
  currentTotal: number;
  report: CompatibilityReport;
  tradeOffs: TradeOff[];
  /** RULES = the AI couldn't help, so the plain-Java optimizer answered */
  source: 'AI' | 'AI_AND_RULES' | 'RULES';
}

/** POST /api/forge/recommend (logged-in; 10 AI requests per hour). preferences = the customer's own wishes. */
export interface RecommendRequest {
  budget: number;
  useCase: UseCase;
  preferences?: string;
}

/** One part of ForgeAI's build (all sold and in stock when it answered). */
export interface RecommendedLine {
  productId: number;
  sku: string;
  name: string;
  productType: ProductType;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

/**
 * ForgeAI's answer: one build that passed the rule engine, plus checked trade-offs for it.
 * withinBudget false: nothing compatible fits the budget, so build is the closest one above it (see message).
 */
export interface RecommendationResponse {
  build: { name: string; summary: string; items: RecommendedLine[]; report: CompatibilityReport };
  tradeOffs: TradeOff[];
  tradeOffSource: AdviceResponse['source'];
  /** the AI's first answer had problems and it was asked once to fix them */
  retried: boolean;
  withinBudget: boolean;
  message: string | null;
  /** RULES: the AI couldn't answer (or is switched off), so the plain-Java rule engine built this PC */
  buildSource: 'AI' | 'RULES';
}

/** GET /api/forge/quota: ForgeAI requests left this hour (/recommend and /advise share them). */
export interface AiQuota {
  limit: number;
  remaining: number;
  /** when the counting hour ends; null when no request was made in it yet */
  resetsInSeconds: number | null;
}
