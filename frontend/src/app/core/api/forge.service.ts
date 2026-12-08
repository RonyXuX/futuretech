import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { SHOW_ERRORS_MYSELF } from '../errors/error.interceptor';
import { AdviceResponse, BuildItem, CompatibilityReport, ImproveRequest, OptimizeResponse, RecommendationResponse,
  RecommendRequest } from '../models/forge';

/** ForgeAI endpoints. /check is open to guests and is plain Java (the rule engine), no AI. */
@Injectable({ providedIn: 'root' })
export class ForgeService {
  private readonly http = inject(HttpClient);

  /** The builder calls this after every change, so its errors are shown on the page, not as pop-ups. */
  check(items: BuildItem[]): Observable<CompatibilityReport> {
    return this.http.post<CompatibilityReport>('/api/forge/check', { items },
      { context: showErrorsMyself() });
  }

  /** Plain Java, open to guests: cheaper parts that keep the build working (and a few worthwhile upgrades). */
  optimize(request: ImproveRequest): Observable<OptimizeResponse> {
    return this.http.post<OptimizeResponse>('/api/forge/optimize', request, { context: showErrorsMyself() });
  }

  /** Logged-in only; counts as one of the user's AI requests (10 per hour, then 429). Takes 15-60 s (a retry or the fallback model). */
  advise(request: ImproveRequest): Observable<AdviceResponse> {
    return this.http.post<AdviceResponse>('/api/forge/advise', request, { context: showErrorsMyself() });
  }

  /** Logged-in only, one of the 10 AI requests per hour. Two AI calls (build, then trade-offs): 30-120 s. */
  recommend(request: RecommendRequest): Observable<RecommendationResponse> {
    return this.http.post<RecommendationResponse>('/api/forge/recommend', request, { context: showErrorsMyself() });
  }
}

function showErrorsMyself(): HttpContext {
  return new HttpContext().set(SHOW_ERRORS_MYSELF, true);
}
