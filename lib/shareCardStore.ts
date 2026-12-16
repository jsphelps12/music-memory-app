import type { PartialMoment } from "@/types";

// Consume-once hand-off from ShareMomentSheet to the share-card screen
// (app/share-card.tsx). Separate from momentCache: that slot is typed to card
// columns and belongs to the detail screen's entry, and the card also needs
// the moment's resolved photo URLs.
export interface MomentCardData {
  kind?: "moment";
  moment: PartialMoment;
  /** Public photo URLs, already resolved (getPublicPhotoUrl). */
  photoUrls: string[];
}

/** Your year in colour (app/year-colour/[year].tsx): the quilt of its days. */
export interface YearCardData {
  kind: "year";
  year: number;
  /** "M-D" (1-based month and day) → that day's covers, first three. */
  days: Map<string, string[]>;
  momentCount: number;
}

export type ShareCardData = MomentCardData | YearCardData;

let pending: ShareCardData | null = null;

export function setShareCardData(data: ShareCardData) {
  pending = data;
}

export function consumeShareCardData(): ShareCardData | null {
  const snap = pending;
  pending = null;
  return snap;
}
