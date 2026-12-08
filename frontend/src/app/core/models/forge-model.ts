import { ProductType } from './product';

// Mirrors the backend DTOs ForgeModelSummaryDto, ForgeModelDto and SavedBuildDto.Line.

/**
 * The shop's "ForgeAI Models" tab: its ?category= value (it is not a product category). Kept here, not in the
 * component, so the home page can link to the tab without downloading the shop's code.
 */
export const FORGEAI_MODELS = 'forgeai-models';

/** One part line of a build, at today's price. available: false once the product is no longer sold. */
export interface BuildLine {
  productId: number;
  sku: string;
  name: string;
  productType: ProductType;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  available: boolean;
}

/** A card in the shop's "ForgeAI Models": a build a customer shared. */
export interface ForgeModelSummary {
  id: number;
  name: string;
  /** "a FutureTech customer", or first name + last initial ("Sara M.") */
  author: string;
  useCase: string | null;
  partCount: number;
  totalPrice: number;
  /** every part is sold and in stock, so the whole build can be bought now */
  available: boolean;
  sharedAt: string;
}

export interface ForgeModelDetail {
  id: number;
  name: string;
  author: string;
  useCase: string | null;
  items: BuildLine[];
  available: boolean;
  sharedAt: string;
}
