// Mirrors the backend DTOs in com.futuretech.dto.account and dto.auth (profile, password).

export type PointReason = 'EARNED_PURCHASE' | 'ORDER_CANCELLED' | 'ADMIN_ADJUSTMENT';

export interface PointEntry {
  /** negative when points were taken back */
  points: number;
  reason: PointReason;
  /** null for an adjustment by the store */
  orderId: number | null;
  createdAt: string;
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
  }
}

export interface PointsHistory {
  balance: number;
  /** newest first */
  history: PointEntry[];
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
