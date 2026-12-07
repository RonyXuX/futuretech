import { ProductSpecs } from '../../core/models/product';

export interface SpecRow {
  label: string;
  value: string;
}

// Every spec field the backend can send (ProductSpecsDto), with a readable name and its unit
const FIELDS: Record<string, { label: string; unit?: string }> = {
  socket: { label: 'Socket' },
  cores: { label: 'Cores' },
  threads: { label: 'Threads' },
  baseClockGhz: { label: 'Base clock', unit: 'GHz' },
  boostClockGhz: { label: 'Boost clock', unit: 'GHz' },
  tdpWatts: { label: 'Power (TDP)', unit: 'W' },
  integratedGraphics: { label: 'Integrated graphics' },
  chipset: { label: 'Chipset' },
  formFactor: { label: 'Form factor' },
  ramType: { label: 'Memory type' },
  ramSlots: { label: 'Memory slots' },
  maxRamGb: { label: 'Max memory', unit: 'GB' },
  m2Slots: { label: 'M.2 slots' },
  capacityGb: { label: 'Capacity', unit: 'GB' },
  modules: { label: 'Modules' },
  speedMhz: { label: 'Speed', unit: 'MHz' },
  vramGb: { label: 'Video memory', unit: 'GB' },
  lengthMm: { label: 'Length', unit: 'mm' },
  storageType: { label: 'Type' },
  wattage: { label: 'Wattage', unit: 'W' },
  efficiencyRating: { label: 'Efficiency' },
  modular: { label: 'Modular' },
  maxMotherboardFormFactor: { label: 'Largest motherboard' },
  maxGpuLengthMm: { label: 'Max graphics card length', unit: 'mm' },
  maxCoolerHeightMm: { label: 'Max cooler height', unit: 'mm' },
  maxPsuFormFactor: { label: 'Power supply size' },
  maxRadiatorMm: { label: 'Max radiator', unit: 'mm' },
  coolerType: { label: 'Cooler type' },
  heightMm: { label: 'Height', unit: 'mm' },
  radiatorMm: { label: 'Radiator', unit: 'mm' },
  supportedSockets: { label: 'Supported sockets' },
  cpuModel: { label: 'Processor' },
  gpuModel: { label: 'Graphics' },
  ramGb: { label: 'Memory', unit: 'GB' },
  storageGb: { label: 'Storage', unit: 'GB' },
  screenSizeInches: { label: 'Screen', unit: '"' },
  operatingSystem: { label: 'Operating system' },
};

// Backend enum values that read badly as they are
const NICE_VALUES: Record<string, string> = {
  MINI_ITX: 'Mini-ITX', MICRO_ATX: 'Micro-ATX', NVME_SSD: 'NVMe SSD', SATA_SSD: 'SATA SSD',
  AIR: 'Air', LIQUID: 'Liquid',
};

/** The spec table rows, in the order the backend sends them; empty fields are left out. */
export function specRows(specs: ProductSpecs | null): SpecRow[] {
  if (!specs) {
    return [];
  }
  return Object.entries(specs)
    .filter(([, value]) => value !== null && value !== '' && !(Array.isArray(value) && value.length === 0))
    .map(([key, value]) => ({ label: FIELDS[key]?.label ?? key, value: format(key, value!) }));
}

function format(key: string, value: string | number | boolean | string[]): string {
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  if (typeof value === 'string') {
    return NICE_VALUES[value] ?? value;
  }
  const unit = FIELDS[key]?.unit;
  // 2000 GB of storage reads better as 2 TB (RAM and VRAM stay in GB)
  if ((key === 'capacityGb' || key === 'storageGb') && value >= 1000) {
    return `${value / 1000} TB`;
  }
  if (unit === '"') {
    return `${value}"`;
  }
  return unit ? `${value} ${unit}` : String(value);
}
