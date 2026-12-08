// Mirrors the backend admin DTOs (com.futuretech.dto.admin).
import { PointEntry } from './account';
import { Order, OrderStatus, OrderSummary } from './order';

/** Who placed an order: contact details only. */
export interface OrderCustomer {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
}

export interface AdminOrderSummary {
  order: OrderSummary;
  customer: OrderCustomer;
}

export interface AdminOrder {
  order: Order;
  customer: OrderCustomer;
}

/**
 * The moves the backend allows (OrderStatus.canChangeTo): PLACED -> SHIPPED -> DELIVERED, PLACED -> CANCELLED.
 * Only used to decide which buttons to show; the backend refuses any other move with 409.
 */
export const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

/** One row of the admin customer list (customers only, never admins). */
export interface AdminCustomerSummary {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  pointsBalance: number;
  createdAt: string;
}

/** One customer: the profile plus the same orders and points history the customer sees (newest first). */
export interface AdminCustomer extends AdminCustomerSummary {
  orders: OrderSummary[];
  pointsHistory: PointEntry[];
}

/** The backend's limits; they only catch typos like an extra zero. */
export const MAX_POINTS_ADJUSTMENT = 100_000;

/**
 * GET /api/admin/dashboard. Sales and best sellers leave cancelled orders out.
 * Staff get no money figures: the three sales periods and the best sellers' revenue are null for them.
 */
export interface AdminDashboard {
  ordersToShip: number;
  hiddenProducts: number;
  customers: number;
  today: Sales | null;
  last7Days: Sales | null;
  last30Days: Sales | null;
  /** last 30 days, most pieces sold first (max 5) */
  topProducts: { productId: number; name: string; unitsSold: number; revenue: number | null }[];
  /** visible products with 5 or fewer left, fewest first (max 10) */
  lowStock: { productId: number; sku: string; name: string; stockQuantity: number }[];
  /** newest 5 */
  recentOrders: AdminOrderSummary[];
}

export interface Sales {
  orders: number;
  revenue: number;
}

/** GET /api/admin/staff (admin only). A disabled account can't log in. */
export interface StaffMember {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  enabled: boolean;
  createdAt: string;
}

export interface CreateStaffRequest {
  email: string;
  /** temporary: they change it under My profile */
  password: string;
  firstName: string;
  lastName: string;
}
