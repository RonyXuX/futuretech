import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { SHOW_ERRORS_MYSELF } from '../errors/error.interceptor';
import { PageResponse } from '../models/page';
import { Category, ProductDetail, ProductSort, ProductSummary } from '../models/product';

/** Every field is optional: a missing one means "don't filter on this". */
export interface ProductQuery {
  category?: string;
  search?: string;
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  sort?: ProductSort;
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

  /** The brands sold in a category (or in the whole store), for the shop's brand filter. */
  getBrands(category?: string): Observable<string[]> {
    const params = category ? new HttpParams().set('category', category) : undefined;
    return this.http.get<string[]>('/api/products/brands', { params });
  }

  searchProducts(query: ProductQuery): Observable<PageResponse<ProductSummary>> {
    let params = new HttpParams()
      .set('page', query.page ?? 0)
      .set('size', query.size ?? 12);
    const filters: Record<string, string | number | boolean | undefined> = {
      category: query.category,
      search: query.search,
      brand: query.brand,
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      inStock: query.inStock || undefined,   // false = "show everything", so it isn't sent
      sort: query.sort,
    };
    for (const [name, value] of Object.entries(filters)) {
      if (value !== undefined && value !== '') {
        params = params.set(name, value);
      }
    }
    return this.http.get<PageResponse<ProductSummary>>('/api/products', { params, context: showErrorsMyself() });
  }

  getProduct(id: number): Observable<ProductDetail> {
    return this.http.get<ProductDetail>(`/api/products/${id}`, { context: showErrorsMyself() });
  }
}

// the shop and product pages show errors in place of their content, so no pop-up as well
function showErrorsMyself(): HttpContext {
  return new HttpContext().set(SHOW_ERRORS_MYSELF, true);
}
