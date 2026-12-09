// Mirrors the backend DTOs in com.futuretech.dto.account and dto.auth (profile, password).

export type PointReason = 'EARNED_PURCHASE' | 'ORDER_CANCELLED' | 'ADMIN_ADJUSTMENT' | 'REDEEMED' | 'REDEEM_REFUNDED';

export interface PointEntry {
  /** negative when points were taken back */
  points: number;
  reason: PointReason;
  /** null for an adjustment by the store */
  orderId: number | null;
  createdAt: string;
  /** when earned points can be spent; null = pending until the order is delivered */
  availableAt: string | null;
}

/** One line of a points history, as the customer and the admin see it. */
export function pointText(entry: PointEntry): string {
  switch (entry.reason) {
    case 'EARNED_PURCHASE':
      return `Earned from order #${entry.orderId}`;
    case 'ORDER_CANCELLED':
      return `Order #${entry.orderId} cancelled`;
    case 'ADMIN_ADJUSTMENT':
      return 'Adjusted by the store';
    case 'REDEEMED':
      return `Spent on order #${entry.orderId}`;
    case 'REDEEM_REFUNDED':
      return `Given back: order #${entry.orderId} cancelled`;
  }
}

export interface PointsHistory {
  /** all points, pending ones included */
  balance: number;
  /** can be spent now */
  available: number;
  /** earned on orders not delivered yet, or delivered less than 30 days ago */
  pending: number;
  /** when the next pending points become usable; null if none have a date yet */
  nextAvailableAt: string | null;
  /** newest first */
  history: PointEntry[];
}

/** GET /api/me/points/usable: what the checkout may offer (the rules live on the server). */
export interface UsablePoints {
  available: number;
  /** 0 when this order can't use points (under the minimum) */
  maxUsable: number;
  maxDiscount: number;
  minimumToUse: number;
  maxPercent: number;
  pointsPerDollar: number;
}

export interface Warranty {
  warrantyId: number;
  orderId: number;
  productId: number;
  sku: string;
  productName: string;
  startDate: string;
  expiryDate: string;
  status: 'ACTIVE' | 'EXPIRED';
  /** 0 when expired */
  daysLeft: number;
}

/** Email is not editable (the backend would need to verify a new address). */
export interface UpdateProfileRequest {
  firstName: string;
  lastName: string;
  phone: string | null;
}
