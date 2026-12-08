import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { showErrorsMyself } from '../errors/error.interceptor';
import { AdminProduct, AdminProductSummary, ProductRequest } from '../models/admin-product';
import { AdminCustomer, AdminCustomerSummary, AdminOrder, AdminOrderSummary } from '../models/admin';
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

  /** Newest accounts first; search matches the email or the full name ("lina had"). */
  listCustomers(search: string | null, page: number): Observable<PageResponse<AdminCustomerSummary>> {
    let params = new HttpParams().set('page', page).set('size', ADMIN_PAGE_SIZE);
    if (search) {
      params = params.set('search', search);
    }
    return this.http.get<PageResponse<AdminCustomerSummary>>('/api/admin/customers', { params, context: showErrorsMyself() });
  }

  getCustomer(id: number): Observable<AdminCustomer> {
    return this.http.get<AdminCustomer>(`/api/admin/customers/${id}`, { context: showErrorsMyself() });
  }

  /** Positive adds, negative takes away; 409 if the balance would go below 0. Answers with the updated customer. */
  adjustPoints(id: number, amount: number): Observable<AdminCustomer> {
    return this.http.post<AdminCustomer>(`/api/admin/customers/${id}/points`, { amount }, { context: showErrorsMyself() });
  }

  /** Visible and hidden products; active true/false = only visible/hidden, null = both. Newest first. */
  listProducts(query: { search: string | null; category: string | null; active: boolean | null; page: number }):
    Observable<PageResponse<AdminProductSummary>> {
    let params = new HttpParams().set('page', query.page).set('size', ADMIN_PAGE_SIZE);
    if (query.search) {
      params = params.set('search', query.search);
    }
    if (query.category) {
      params = params.set('category', query.category);
    }
    if (query.active !== null) {
      params = params.set('active', query.active);
    }
    return this.http.get<PageResponse<AdminProductSummary>>('/api/admin/products', { params, context: showErrorsMyself() });
  }

  /** Hidden products too (the shop's /api/products/{id} answers 404 for them). */
  getProduct(id: number): Observable<AdminProduct> {
    return this.http.get<AdminProduct>(`/api/admin/products/${id}`, { context: showErrorsMyself() });
  }

  createProduct(request: ProductRequest): Observable<AdminProduct> {
    return this.http.post<AdminProduct>('/api/admin/products', request, { context: showErrorsMyself() });
  }

  updateProduct(id: number, request: ProductRequest): Observable<AdminProduct> {
    return this.http.put<AdminProduct>(`/api/admin/products/${id}`, request, { context: showErrorsMyself() });
  }

  /** Hide or show in the shop. Products are never deleted: old orders and saved builds still point to them. */
  setProductActive(id: number, active: boolean): Observable<AdminProduct> {
    return this.http.patch<AdminProduct>(`/api/admin/products/${id}/active`, { active }, { context: showErrorsMyself() });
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
