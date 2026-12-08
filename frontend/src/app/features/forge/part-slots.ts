import { ProductType } from '../../core/models/product';

export interface PartSlot {
  type: ProductType;
  label: string;
  /** the shop category the picker lists (backend ProductType.categorySlug) */
  category: string;
  /** RAM sticks and drives: several products and a quantity; every other slot holds one part */
  multiple: boolean;
  /** Material Symbols icon for the slot's tile */
  icon: string;
}

/** The 8 parts of a PC, in the order the builder shows them. */
export const PART_SLOTS: PartSlot[] = [
  { type: 'CPU', label: 'Processor (CPU)', category: 'processors', multiple: false, icon: 'memory' },
  { type: 'MOTHERBOARD', label: 'Motherboard', category: 'motherboards', multiple: false, icon: 'developer_board' },
  { type: 'RAM', label: 'Memory (RAM)', category: 'memory', multiple: true, icon: 'memory_alt' },
  { type: 'GPU', label: 'Graphics card (GPU)', category: 'graphics-cards', multiple: false, icon: 'videogame_asset' },
  { type: 'STORAGE', label: 'Storage', category: 'storage', multiple: true, icon: 'hard_drive' },
  { type: 'PSU', label: 'Power supply (PSU)', category: 'power-supplies', multiple: false, icon: 'power' },
  { type: 'CASE', label: 'Case', category: 'cases', multiple: false, icon: 'computer' },
  { type: 'COOLER', label: 'CPU cooler', category: 'cpu-coolers', multiple: false, icon: 'mode_fan' },
];

export function slotOf(type: ProductType): PartSlot | undefined {
  return PART_SLOTS.find((s) => s.type === type);
}

/** "Missing: Power supply (PSU), Case" */
export function slotLabel(type: ProductType): string {
  return slotOf(type)?.label ?? type;
}
