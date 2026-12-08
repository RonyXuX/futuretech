import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { SHOW_ERRORS_MYSELF } from '../errors/error.interceptor';
import { SaveBuildRequest, SavedBuild, SavedBuildSummary } from '../models/saved-build';

/** The logged-in customer's saved builds (/api/builds). Someone else's build answers 404. */
@Injectable({ providedIn: 'root' })
export class SavedBuildService {
  private readonly http = inject(HttpClient);

  list(): Observable<SavedBuildSummary[]> {
    return this.http.get<SavedBuildSummary[]>('/api/builds');
  }

  get(id: number): Observable<SavedBuild> {
    return this.http.get<SavedBuild>(`/api/builds/${id}`);
  }

  // the save pop-up shows its errors next to the fields (name, sharing, the 20-build limit)
  create(request: SaveBuildRequest): Observable<SavedBuild> {
    return this.http.post<SavedBuild>('/api/builds', request, { context: showErrorsMyself() });
  }

  update(id: number, request: SaveBuildRequest): Observable<SavedBuild> {
    return this.http.put<SavedBuild>(`/api/builds/${id}`, request, { context: showErrorsMyself() });
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`/api/builds/${id}`);
  }
}

function showErrorsMyself(): HttpContext {
  return new HttpContext().set(SHOW_ERRORS_MYSELF, true);
}
