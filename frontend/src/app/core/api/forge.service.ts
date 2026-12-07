import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { SHOW_ERRORS_MYSELF } from '../errors/error.interceptor';
import { BuildItem, CompatibilityReport } from '../models/forge';

/** ForgeAI endpoints. /check is open to guests and is plain Java (the rule engine), no AI. */
@Injectable({ providedIn: 'root' })
export class ForgeService {
  private readonly http = inject(HttpClient);

  /** The builder calls this after every change, so its errors are shown on the page, not as pop-ups. */
  check(items: BuildItem[]): Observable<CompatibilityReport> {
    return this.http.post<CompatibilityReport>('/api/forge/check', { items },
      { context: new HttpContext().set(SHOW_ERRORS_MYSELF, true) });
  }
}
