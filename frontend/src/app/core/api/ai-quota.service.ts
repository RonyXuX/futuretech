import { HttpClient } from '@angular/common/http';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { showErrorsMyself } from '../errors/error.interceptor';
import { AiQuota } from '../models/forge';

/**
 * How many ForgeAI requests the customer has left this hour, for "7 of 10 left" on /forge and in the builder.
 * Pages call refresh() when they open and after every AI request. null = unknown (guest, or not loaded):
 * then nothing is shown and the backend's 429 still protects the limit.
 */
@Injectable({ providedIn: 'root' })
export class AiQuotaService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly quota = signal<AiQuota | null>(null);
  private resetTimer?: ReturnType<typeof setTimeout>;

  readonly current = this.quota.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.resetTimer));
  }

  refresh(): void {
    clearTimeout(this.resetTimer);
    if (!this.auth.isLoggedIn()) {
      this.quota.set(null);
      return;
    }
    this.http.get<AiQuota>('/api/forge/quota', { context: showErrorsMyself() }).subscribe({
      next: (quota) => {
        this.quota.set(quota);
        // all used: ask again when the hour ends, so the button comes back without a reload
        if (quota.remaining === 0 && quota.resetsInSeconds !== null) {
          this.resetTimer = setTimeout(() => this.refresh(), (quota.resetsInSeconds + 1) * 1000);
        }
      },
      error: () => this.quota.set(null),
    });
  }
}

/** "7 of 10 ForgeAI requests left this hour", or when the next ones come. */
export function quotaText(quota: AiQuota): string {
  if (quota.remaining > 0) {
    return `${quota.remaining} of ${quota.limit} ForgeAI ${quota.limit === 1 ? 'request' : 'requests'} left this hour.`;
  }
  const minutes = Math.max(1, Math.ceil((quota.resetsInSeconds ?? 3600) / 60));
  return `No ForgeAI requests left this hour. New ones in ${minutes} min.`;
}
