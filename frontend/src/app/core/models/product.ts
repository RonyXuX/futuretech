// Mirrors the backend DTOs (com.futuretech.dto). Keep these in sync when the API changes.

export type ProductType =
  | 'CPU' | 'MOTHERBOARD' | 'RAM' | 'GPU' | 'STORAGE' | 'PSU' | 'CASE' | 'COOLER'
  | 'LAPTOP' | 'DESKTOP' | 'ACCESSORY' | 'PERIPHERAL';

export interface ProductSummary {
  id: number;
  sku: string;
  name: string;
  brand: string;
  price: number;
  inStock: boolean;
  stockQuantity: number;
  productType: ProductType;
  categorySlug: string;
  categoryName: string;
  performanceScore: number | null;
  imageUrl: string | null;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string | null;
}


/** Backend ProductSort: the shop's "Sort by" choices. */
export type ProductSort = 'NEWEST' | 'PRICE_ASC' | 'PRICE_DESC' | 'NAME' | 'PERFORMANCE';

/**
 * The spec table (backend ProductSpecsDto): its fields depend on the product type (a CPU has socket and
 * cores, a GPU has vramGb...), so the product page shows whatever fields come back. null = no specs
 * (accessories, peripherals).
 */
export type ProductSpecs = Record<string, string | number | boolean | string[] | null>;

export interface ProductDetail {
  id: number;
  sku: string;
  name: string;
  brand: string;
  description: string | null;
  price: number;
  inStock: boolean;
  stockQuantity: number;
  productType: ProductType;
  category: Category;
  warrantyMonths: number;
  performanceScore: number | null;
  imageUrl: string | null;
  specs: ProductSpecs | null;
}
