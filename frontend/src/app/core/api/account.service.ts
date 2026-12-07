import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { SHOW_ERRORS_MYSELF } from '../errors/error.interceptor';
import { PointsHistory, Warranty } from '../models/account';

/** The logged-in customer's points and warranties (profile and password changes are in AuthService). */
@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);

  getPoints(): Observable<PointsHistory> {
    return this.http.get<PointsHistory>('/api/me/points', { context: showErrorsMyself() });
  }

  getWarranties(): Observable<Warranty[]> {
    return this.http.get<Warranty[]>('/api/me/warranties', { context: showErrorsMyself() });
  }
}

/** The account tabs show their own errors in place. */
function showErrorsMyself(): HttpContext {
  return new HttpContext().set(SHOW_ERRORS_MYSELF, true);
}
