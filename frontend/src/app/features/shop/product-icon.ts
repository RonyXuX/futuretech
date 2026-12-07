import { ProductType } from '../../core/models/product';

// Shown when a product has no image yet (most seeded products don't).
const TYPE_ICONS: Record<ProductType, string> = {
  CPU: '⚙️', MOTHERBOARD: '🧩', RAM: '🧠', GPU: '🎮', STORAGE: '💾', PSU: '🔋',
  CASE: '🗄️', COOLER: '❄️', LAPTOP: '💻', DESKTOP: '🖥️', ACCESSORY: '🔌', PERIPHERAL: '🖱️',
};

export function productIcon(type: ProductType): string {
  return TYPE_ICONS[type];
}
