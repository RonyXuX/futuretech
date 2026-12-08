import { BuildItem, CompatibilityReport } from './forge';
import { BuildLine } from './forge-model';

// Mirrors the backend DTOs in com.futuretech.dto.build (SaveBuildRequest, SavedBuildDto, SavedBuildSummaryDto).

/** PRIVATE: only the owner sees it. ANONYMOUS / NAMED: shown in the shop's ForgeAI Models. */
export type BuildVisibility = 'PRIVATE' | 'ANONYMOUS' | 'NAMED';
export type BuildSource = 'MANUAL' | 'AI';

/** The backend keeps at most this many builds per customer (409 above it). */
export const MAX_SAVED_BUILDS = 20;

export const VISIBILITY_TEXT: Record<BuildVisibility, string> = {
  PRIVATE: 'Private',
  ANONYMOUS: 'Shared anonymously',
  NAMED: 'Shared with my name',
};

/** A line in "My builds". totalPrice is at today's prices. */
export interface SavedBuildSummary {
  id: number;
  name: string;
  source: BuildSource;
  visibility: BuildVisibility;
  useCase: string | null;
  budget: number | null;
  partCount: number;
  totalPrice: number;
  createdAt: string;
}

/** One saved build with its parts and a fresh compatibility report. */
export interface SavedBuild {
  id: number;
  name: string;
  source: BuildSource;
  visibility: BuildVisibility;
  useCase: string | null;
  budget: number | null;
  createdAt: string;
  items: BuildLine[];
  report: CompatibilityReport;
}

/** POST /api/builds and PUT /api/builds/{id}. visibility missing: PRIVATE on save, unchanged on update. */
export interface SaveBuildRequest {
  name: string;
  useCase?: string;
  items: BuildItem[];
  visibility?: BuildVisibility;
  /** AI when saving a ForgeAI recommendation; missing = MANUAL. Ignored on update. */
  source?: BuildSource;
}
