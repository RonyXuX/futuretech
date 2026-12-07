import { ProductType } from './product';

// Mirrors the backend DTOs in com.futuretech.dto.forge and com.futuretech.forge.Issue.

/** One part of a build as the API wants it. RAM and storage can have a quantity of 1-8, the rest 1. */
export interface BuildItem {
  productId: number;
  quantity: number;
}

export interface Issue {
  /** the rule that found it, e.g. "socket", "psu-wattage" */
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
