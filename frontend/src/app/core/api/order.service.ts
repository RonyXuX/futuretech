import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { SHOW_ERRORS_MYSELF } from '../errors/error.interceptor';
import { Order, OrderSummary, PlaceOrderRequest } from '../models/order';

/** The customer's own orders (logged-in only; the auth interceptor adds the token). */
@Injectable({ providedIn: 'root' })
export class OrderService {
  private readonly http = inject(HttpClient);

  /** Errors (out of stock, a field missing) are shown on the checkout page itself, not as a pop-up. */
  placeOrder(request: PlaceOrderRequest): Observable<Order> {
    return this.http.post<Order>('/api/orders', request, { context: showErrorsMyself() });
  }

  getOrder(id: number): Observable<Order> {
    return this.http.get<Order>(`/api/orders/${id}`, { context: showErrorsMyself() });
  }

  /** Newest first. Not paged: a customer has a handful of orders. */
  listOrders(): Observable<OrderSummary[]> {
    return this.http.get<OrderSummary[]>('/api/orders', { context: showErrorsMyself() });
  }

  /** Only PLACED orders (409 otherwise). The backend puts the stock back, removes the warranties and takes back the points. */
  cancelOrder(id: number): Observable<Order> {
    return this.http.post<Order>(`/api/orders/${id}/cancel`, null, { context: showErrorsMyself() });
  }
}

function showErrorsMyself(): HttpContext {
  return new HttpContext().set(SHOW_ERRORS_MYSELF, true);
}
