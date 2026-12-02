import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { SHOW_ERRORS_MYSELF } from '../errors/error.interceptor';
import { PageResponse } from '../models/page';
import { Category, ProductDetail, ProductSummary } from '../models/product';

export interface ProductQuery {
  category?: string;
  page?: number;
  size?: number;
}

// Relative URLs: in development proxy.conf.json forwards /api to Spring Boot on :8080.
@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly http = inject(HttpClient);

  getCategories(): Observable<Category[]> {
    return this.http.get<Category[]>('/api/categories');
  }

  /** S: the specs shape of this product type, e.g. ComputerSpecs for a desktop. */
  getProduct<S = Record<string, unknown>>(
    id: number,
    options: { showErrorsMyself?: boolean } = {},
  ): Observable<ProductDetail<S>> {
    const context = new HttpContext().set(SHOW_ERRORS_MYSELF, options.showErrorsMyself ?? false);
    return this.http.get<ProductDetail<S>>(`/api/products/${id}`, { context });
  }

  searchProducts(query: ProductQuery): Observable<PageResponse<ProductSummary>> {
    let params = new HttpParams()
      .set('page', query.page ?? 0)
      .set('size', query.size ?? 12);
    if (query.category) {
      params = params.set('category', query.category);
    }
    // the shop page shows this error in place of the product grid, so no pop-up as well
    const context = new HttpContext().set(SHOW_ERRORS_MYSELF, true);
    return this.http.get<PageResponse<ProductSummary>>('/api/products', { params, context });
  }
}
