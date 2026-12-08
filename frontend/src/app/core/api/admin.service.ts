import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { showErrorsMyself } from '../errors/error.interceptor';
import { AdminOrder, AdminOrderSummary } from '../models/admin';
import { OrderStatus } from '../models/order';
import { PageResponse } from '../models/page';

export const ADMIN_PAGE_SIZE = 20;

/** The admin API (/api/admin/**, ADMIN role only). Every admin page shows its errors in place. */
@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);

  /** Newest first; status null = every status. */
  listOrders(status: OrderStatus | null, page: number): Observable<PageResponse<AdminOrderSummary>> {
    let params = new HttpParams().set('page', page).set('size', ADMIN_PAGE_SIZE);
    if (status) {
      params = params.set('status', status);
    }
    return this.http.get<PageResponse<AdminOrderSummary>>('/api/admin/orders', { params, context: showErrorsMyself() });
  }

  getOrder(id: number): Observable<AdminOrder> {
    return this.http.get<AdminOrder>(`/api/admin/orders/${id}`, { context: showErrorsMyself() });
  }

  /** A cancel also puts the stock back, removes the warranties and takes back the points (backend). */
  changeOrderStatus(id: number, status: OrderStatus): Observable<AdminOrder> {
    return this.http.patch<AdminOrder>(`/api/admin/orders/${id}/status`, { status }, { context: showErrorsMyself() });
  }

  // The Overview counts: a one-row page of each list, read only for its totalElements (no extra endpoint needed)

  countOrders(status: OrderStatus): Observable<number> {
    return this.count('/api/admin/orders', new HttpParams().set('status', status));
  }

  countHiddenProducts(): Observable<number> {
    return this.count('/api/admin/products', new HttpParams().set('active', false));
  }

  countCustomers(): Observable<number> {
    return this.count('/api/admin/customers', new HttpParams());
  }

  private count(url: string, params: HttpParams): Observable<number> {
    return this.http.get<PageResponse<unknown>>(url, { params: params.set('size', 1), context: showErrorsMyself() })
      .pipe(map((page) => page.totalElements));
  }
}
