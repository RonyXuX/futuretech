// Mirrors the backend DTOs PlaceOrderRequest and OrderDto (com.futuretech.dto.order).

export type OrderStatus = 'PLACED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export const ORDER_STATUS_TEXT: Record<OrderStatus, string> = {
  PLACED: 'Placed', SHIPPED: 'Shipped', DELIVERED: 'Delivered', CANCELLED: 'Cancelled',
};

export interface Shipping {
  fullName: string;
  address: string;
  city: string;
  phone: string;
}

/** No prices on purpose: the server always charges its own current prices. */
export interface PlaceOrderRequest {
  items: { productId: number; quantity: number }[];
  shipping: Shipping;
  /** Fake card: the server checks the format (Luhn, MM/YY, CVC) and drops it, never saved. */
  payment: { cardNumber: string; expiry: string; cvc: string };
  /** optional; the server checks the rules (from 500, at most 20% of the order, only available points) */
  pointsToUse?: number;
}

export interface OrderLine {
  productId: number;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  /** null for a cancelled order */
  warrantyExpiresOn: string | null;
}

export interface Order {
  id: number;
  status: OrderStatus;
  /** what was paid: subtotalAmount (the items) minus pointsDiscount */
  totalAmount: number;
  subtotalAmount: number;
  pointsUsed: number;
  pointsDiscount: number;
  pointsEarned: number;
  createdAt: string;
  shipping: Shipping;
  items: OrderLine[];
}

/** One row of the customer's order list (backend OrderSummaryDto). */
export interface OrderSummary {
  id: number;
  status: OrderStatus;
  totalAmount: number;
  /** number of pieces, not of different products */
  itemCount: number;
  createdAt: string;
}
