import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { showErrorsMyself } from '../errors/error.interceptor';
import { PointsHistory, UsablePoints, Warranty } from '../models/account';

/** The logged-in customer's points and warranties (profile and password changes are in AuthService). */
@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);

  getPoints(): Observable<PointsHistory> {
    return this.http.get<PointsHistory>('/api/me/points', { context: showErrorsMyself() });
  }

  /** What the checkout may offer for an order of this size. */
  getUsablePoints(subtotal: number): Observable<UsablePoints> {
    return this.http.get<UsablePoints>('/api/me/points/usable', {
      params: { subtotal: subtotal.toFixed(2) }, context: showErrorsMyself(),   // the checkout just hides the box
    });
  }

  getWarranties(): Observable<Warranty[]> {
    return this.http.get<Warranty[]>('/api/me/warranties', { context: showErrorsMyself() });
  }
}
