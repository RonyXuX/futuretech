// Admin product editing: mirrors the backend ProductRequest and SpecsRequest (com.futuretech.dto.admin).
import { ProductDetail, ProductSpecs, ProductSummary, ProductType } from './product';

/** Every product type with its one category (backend ProductType.categorySlug; the backend enforces it). */
export const PRODUCT_TYPES: { type: ProductType; label: string; category: string }[] = [
  { type: 'CPU', label: 'Processor (CPU)', category: 'processors' },
  { type: 'MOTHERBOARD', label: 'Motherboard', category: 'motherboards' },
  { type: 'RAM', label: 'Memory (RAM)', category: 'memory' },
  { type: 'GPU', label: 'Graphics card (GPU)', category: 'graphics-cards' },
  { type: 'STORAGE', label: 'Storage', category: 'storage' },
  { type: 'PSU', label: 'Power supply (PSU)', category: 'power-supplies' },
  { type: 'CASE', label: 'Case', category: 'cases' },
  { type: 'COOLER', label: 'CPU cooler', category: 'cpu-coolers' },
  { type: 'LAPTOP', label: 'Laptop', category: 'laptops' },
  { type: 'DESKTOP', label: 'Desktop', category: 'desktops' },
  { type: 'ACCESSORY', label: 'Accessory', category: 'accessories' },
  { type: 'PERIPHERAL', label: 'Peripheral', category: 'peripherals' },
];

export function typeInfo(type: ProductType) {
  return PRODUCT_TYPES.find((t) => t.type === type)!;
}

export type AdminProductSummary = ProductSummary & { active: boolean };
/** costPrice: what the store pays; only sent to the admin (missing for staff). */
export type AdminProduct = ProductDetail & { active: boolean; costPrice?: number };

/** The backend's spec record names (SpecsRequest "kind"); laptops and desktops share COMPUTER. */
export type SpecKind = 'CPU' | 'MOTHERBOARD' | 'RAM' | 'GPU' | 'STORAGE' | 'PSU' | 'CASE' | 'COOLER' | 'COMPUTER';

/** null = no specs (accessories, peripherals: the backend refuses specs for them). */
export function specKindOf(type: ProductType): SpecKind | null {
  switch (type) {
    case 'LAPTOP':
    case 'DESKTOP':
      return 'COMPUTER';
    case 'ACCESSORY':
    case 'PERIPHERAL':
      return null;
    default:
      return type;
  }
}

/**
 * One input of the specs part of the form. One generic renderer draws any kind from these lists, so a new
 * spec field is one line here (plus the backend), not new HTML.
 *  - int / decimal: number inputs; min is the backend's @Positive (1 / 0.1) or @PositiveOrZero (0)
 *  - list: comma-separated text sent as an array (cooler sockets)
 *  - showIf: only for one value of another field (an air cooler has a height, a liquid one a radiator)
 */
export interface SpecField {
  key: string;
  label: string;
  type: 'text' | 'int' | 'decimal' | 'bool' | 'select' | 'list';
  required: boolean;
  unit?: string;
  min?: number;
  maxLength?: number;
  options?: { value: string; label: string }[];
  showIf?: { key: string; value: string };
  hint?: string;
}

const FORM_FACTORS = [
  { value: 'ATX', label: 'ATX' }, { value: 'MICRO_ATX', label: 'Micro-ATX' }, { value: 'MINI_ITX', label: 'Mini-ITX' },
];
const RAM_TYPES = [{ value: 'DDR4', label: 'DDR4' }, { value: 'DDR5', label: 'DDR5' }];
const PSU_SIZES = [{ value: 'ATX', label: 'ATX' }, { value: 'SFX', label: 'SFX' }];

const text = (key: string, label: string, maxLength: number, required = true): SpecField =>
  ({ key, label, type: 'text', required, maxLength });
const int = (key: string, label: string, unit?: string, min = 1): SpecField =>
  ({ key, label, type: 'int', required: true, unit, min });
const select = (key: string, label: string, options: SpecField['options']): SpecField =>
  ({ key, label, type: 'select', required: true, options });

export const SPEC_FIELDS: Record<SpecKind, SpecField[]> = {
  CPU: [
    text('socket', 'Socket', 20), int('cores', 'Cores'), int('threads', 'Threads'),
    { key: 'baseClockGhz', label: 'Base clock', type: 'decimal', required: true, unit: 'GHz', min: 0.1 },
    { key: 'boostClockGhz', label: 'Boost clock', type: 'decimal', required: false, unit: 'GHz', min: 0.1 },
    int('tdpWatts', 'Power (TDP)', 'W'),
    { key: 'integratedGraphics', label: 'Integrated graphics', type: 'bool', required: false },
  ],
  MOTHERBOARD: [
    text('socket', 'Socket', 20), text('chipset', 'Chipset', 30), select('formFactor', 'Form factor', FORM_FACTORS),
    select('ramType', 'Memory type', RAM_TYPES), int('ramSlots', 'Memory slots'), int('maxRamGb', 'Max memory', 'GB'),
    int('m2Slots', 'M.2 slots', undefined, 0),
  ],
  RAM: [
    select('ramType', 'Memory type', RAM_TYPES), int('capacityGb', 'Capacity (whole kit)', 'GB'),
    int('modules', 'Modules (sticks)'), int('speedMhz', 'Speed', 'MHz'),
  ],
  GPU: [text('chipset', 'Chipset', 50), int('vramGb', 'Video memory', 'GB'), int('lengthMm', 'Length', 'mm'),
    int('tdpWatts', 'Power (TDP)', 'W')],
  STORAGE: [
    select('storageType', 'Type', [{ value: 'NVME_SSD', label: 'NVMe SSD' }, { value: 'SATA_SSD', label: 'SATA SSD' },
      { value: 'HDD', label: 'Hard drive' }]),
    int('capacityGb', 'Capacity', 'GB'),
  ],
  PSU: [int('wattage', 'Wattage', 'W'), text('efficiencyRating', 'Efficiency (e.g. 80+ Gold)', 30),
    { key: 'modular', label: 'Modular cables', type: 'bool', required: false }, select('formFactor', 'Size', PSU_SIZES)],
  CASE: [
    select('maxMotherboardFormFactor', 'Largest motherboard', FORM_FACTORS), int('maxGpuLengthMm', 'Max GPU length', 'mm'),
    int('maxCoolerHeightMm', 'Max cooler height', 'mm'), select('maxPsuFormFactor', 'Largest PSU', PSU_SIZES),
    { ...int('maxRadiatorMm', 'Largest radiator', 'mm', 0), hint: '0 = no radiator fits' },
  ],
  COOLER: [
    select('coolerType', 'Type', [{ value: 'AIR', label: 'Air' }, { value: 'LIQUID', label: 'Liquid (AIO)' }]),
    { ...int('heightMm', 'Height', 'mm'), showIf: { key: 'coolerType', value: 'AIR' } },
    { ...int('radiatorMm', 'Radiator size', 'mm'), showIf: { key: 'coolerType', value: 'LIQUID' } },
    { key: 'supportedSockets', label: 'Supported sockets', type: 'list', required: true, maxLength: 20,
      hint: 'Separate with commas, e.g. AM5, LGA1700' },
  ],
  COMPUTER: [
    text('cpuModel', 'Processor', 100), text('gpuModel', 'Graphics', 100), int('ramGb', 'Memory', 'GB'),
    int('storageGb', 'Storage', 'GB'),
    { key: 'screenSizeInches', label: 'Screen size', type: 'decimal', required: false, unit: 'in', min: 0.1,
      hint: 'Laptops only' },
    text('operatingSystem', 'Operating system', 50, false),
  ],
};

/** Sent to POST /api/admin/products and PUT /api/admin/products/{id} (an update replaces every field). */
export interface ProductRequest {
  sku: string;
  name: string;
  brand: string;
  description: string | null;
  imageUrl: string | null;
  price: number;
  costPrice: number;
  stockQuantity: number;
  categorySlug: string;
  productType: ProductType;
  warrantyMonths: number;
  performanceScore: number | null;
  specs: (ProductSpecs & { kind: SpecKind }) | null;
}
