import type { QueryClient } from "@tanstack/react-query";
import type { Moment } from "@/types";
import { invalidateMomentCaches } from "@/lib/cacheInvalidation";
import { markTimelineDeleted, markTimelineStale } from "@/lib/timelineRefresh";

/**
 * What changed: a moment saved (created or edited; pass the saved row), one
 * deleted (its id), or something without a moment to hand over (a bulk change).
 */
export type MomentsChange = { moment: Moment } | { deletedId: string } | Record<string, never>;

/**
 * The one call after a moment changes. Moment data lives in two layers that
 * don't know about each other: the React Query caches (lib/cacheInvalidation.ts)
 * and the Journal, which keeps its own list (lib/timelineRefresh.ts). This
 * tells both. A saved moment is handed to the Journal, which replaces its row
 * by id wherever it's loaded, so an edit to a moment past the first page
 * shows without waiting for a reload.
 */
export function momentsChanged(queryClient: QueryClient, userId: string | undefined, change: MomentsChange = {}): void {
  if ("deletedId" in change) markTimelineDeleted(change.deletedId);
  else markTimelineStale("moment" in change ? change.moment : undefined);
  invalidateMomentCaches(queryClient, userId);
}
