import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { saveFile } from '../download/save-file';
import { showErrorsMyself } from '../errors/error.interceptor';
import { AdminProduct, AdminProductSummary, ProductRequest } from '../models/admin-product';
import {
  AdminCustomer, AdminCustomerSummary, AdminDashboard, AdminOrder, AdminOrderSummary, CreateStaffRequest, StaffMember,
} from '../models/admin';
import { OrderStatus } from '../models/order';
import { PageResponse } from '../models/page';
import { SalesReport } from '../models/admin-report';

export const ADMIN_PAGE_SIZE = 20;

/** The CSV downloads (backend AdminExportController). */
export type ExportKind = 'orders' | 'sales' | 'products' | 'customers' | 'sales-report';

/** The admin API (/api/admin/**, ADMIN role only). Every admin page shows its errors in place. */
@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);

  /** Newest first; status null = every status; search = an order number ("41", "#41") or the customer's email or name. */
  listOrders(status: OrderStatus | null, search: string | null, page: number): Observable<PageResponse<AdminOrderSummary>> {
    let params = new HttpParams().set('page', page).set('size', ADMIN_PAGE_SIZE);
    if (status) {
      params = params.set('status', status);
    }
    if (search) {
      params = params.set('search', search);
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

  /** Adds pieces to the stock (negative removes); 409 if it would go below 0. Answers with the updated product. */
  addStock(id: number, amount: number): Observable<AdminProduct> {
    return this.http.post<AdminProduct>(`/api/admin/products/${id}/stock`, { amount }, { context: showErrorsMyself() });
  }

  /** Admin only. from/to = YYYY-MM-DD, both included; null = the backend default (the last 30 days, or no start). */
  getSalesReport(from: string | null, to: string | null): Observable<SalesReport> {
    let params = new HttpParams();
    if (from) {
      params = params.set('from', from);
    }
    if (to) {
      params = params.set('to', to);
    }
    return this.http.get<SalesReport>('/api/admin/reports/sales', { params, context: showErrorsMyself() });
  }

  /** Everything on the Overview in one call. */
  getDashboard(): Observable<AdminDashboard> {
    return this.http.get<AdminDashboard>('/api/admin/dashboard', { context: showErrorsMyself() });
  }

  /**
   * Downloads a CSV (admin only) and saves it: every row matching the filters, not a page. Empty filters are left out.
   * Fetched with HttpClient because the token is a header (a plain link couldn't send it). The file name comes from
   * the server's Content-Disposition header (futuretech-orders-2026-12-09.csv).
   */
  downloadCsv(kind: ExportKind, filters: Record<string, string | null>): Observable<void> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value) {
        params = params.set(key, value);
      }
    }
    return this.http.get(`/api/admin/export/${kind}.csv`, {
      params, observe: 'response', responseType: 'blob', context: showErrorsMyself(),
    }).pipe(map((response) => saveFile(
      response.body ?? new Blob(),
      /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? `futuretech-${kind}.csv`,
    )));
  }

  // ---------- staff accounts (admin only) ----------

  listStaff(): Observable<StaffMember[]> {
    return this.http.get<StaffMember[]>('/api/admin/staff', { context: showErrorsMyself() });
  }

  /** 409 if the email already has an account (customer or staff). */
  createStaff(request: CreateStaffRequest): Observable<StaffMember> {
    return this.http.post<StaffMember>('/api/admin/staff', request, { context: showErrorsMyself() });
  }

  /** Disabling also logs the account out on every device. */
  setStaffEnabled(id: number, enabled: boolean): Observable<StaffMember> {
    return this.http.patch<StaffMember>(`/api/admin/staff/${id}/enabled`, { enabled }, { context: showErrorsMyself() });
  }
}
