// Mirrors the backend DTOs PlaceOrderRequest and OrderDto (com.futuretech.dto.order).

export type OrderStatus = 'PLACED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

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
  totalAmount: number;
  pointsEarned: number;
  createdAt: string;
  shipping: Shipping;
  items: OrderLine[];
}
