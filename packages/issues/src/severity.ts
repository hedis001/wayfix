export type Impact = "critical" | "serious" | "moderate" | "minor";

export const IMPACT_BASE: Record<Impact, number> = {
  critical: 4,
  serious: 3,
  moderate: 2,
  minor: 1,
};

/** Pages an element must appear on before it counts as a shared component. */
export const SHARED_COMPONENT_PAGES = 3;

const KEY_JOURNEY_PATH =
  /\/(cart|basket|bag|checkout|payment|sign-?in|log-?in|sign-?up|register|account|search)(\/|$)/i;

/**
 * Whether a finding sits in a key journey: navigation, search, forms, or a page such as the
 * cart, checkout or sign-in (plan section 7).
 */
export function isKeyJourney(input: {
  pageUrl: string;
  landmarks: readonly string[];
  inForm: boolean;
}) {
  let path = "/";
  try {
    path = new URL(input.pageUrl).pathname;
  } catch {
    // keep "/"
  }
  return (
    input.inForm ||
    input.landmarks.includes("nav") ||
    input.landmarks.includes("search") ||
    KEY_JOURNEY_PATH.test(path)
  );
}

/** Base score from axe impact (4 to 1), +1 for a key journey, +1 for a shared component. */
export function severityScore(input: {
  impact: Impact | null;
  keyJourney: boolean;
  pagesAffected: number;
}): number {
  const base = IMPACT_BASE[input.impact ?? "minor"];
  return (
    base + (input.keyJourney ? 1 : 0) + (input.pagesAffected >= SHARED_COMPONENT_PAGES ? 1 : 0)
  );
}

export function mostSevereImpact(impacts: readonly (Impact | null)[]): Impact | null {
  let best: Impact | null = null;
  for (const impact of impacts) {
    if (impact && (!best || IMPACT_BASE[impact] > IMPACT_BASE[best])) best = impact;
  }
  return best;
}
