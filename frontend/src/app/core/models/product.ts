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

/** GET /api/products/{id}. S is the specs shape, which depends on the product type (see the *Specs types). */
export interface ProductDetail<S = Record<string, unknown>> {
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
  active: boolean;
  specs: S | null;
}

/** Specs of a LAPTOP or DESKTOP (backend ProductSpecsDto.Computer). */
export interface ComputerSpecs {
  cpuModel: string;
  gpuModel: string | null;
  ramGb: number;
  storageGb: number;
  screenSizeInches: number | null;
  operatingSystem: string | null;
}
