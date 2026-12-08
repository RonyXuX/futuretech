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
