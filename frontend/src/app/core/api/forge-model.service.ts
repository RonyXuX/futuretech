import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { showErrorsMyself } from '../errors/error.interceptor';
import { ForgeModelDetail, ForgeModelSummary } from '../models/forge-model';
import { PageResponse } from '../models/page';

/** The shop's "ForgeAI Models": builds customers shared (GET /api/models, open to guests). */
@Injectable({ providedIn: 'root' })
export class ForgeModelService {
  private readonly http = inject(HttpClient);

  list(page: number, size = 12): Observable<PageResponse<ForgeModelSummary>> {
    const params = new HttpParams().set('page', page).set('size', size);
    // the shop shows this error in place of the grid, like the products list
    const context = showErrorsMyself();
    return this.http.get<PageResponse<ForgeModelSummary>>('/api/models', { params, context });
  }

  get(id: number): Observable<ForgeModelDetail> {
    return this.http.get<ForgeModelDetail>(`/api/models/${id}`);
  }
}
