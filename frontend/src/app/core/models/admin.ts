// Mirrors the backend admin DTOs (com.futuretech.dto.admin).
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
