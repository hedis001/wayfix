// WCAG success criteria and their EN 301 549 clauses. The data lives in a versioned JSON file,
// so moving to a newer standard is a data change (plan section 7).
import data from "./wcag-2.2.json" with { type: "json" };

export type WcagLevel = "A" | "AA" | "AAA";

export type Criterion = {
  id: string;
  name: string;
  level: WcagLevel;
  /** WCAG version that introduced the criterion. */
  version: string;
  /** EN 301 549 clause for web content: chapter 9 mirrors WCAG. */
  en301549: string;
  understandingUrl: string;
  obsolete: boolean;
};

const byId = new Map<string, Criterion>(
  data.criteria.map((c) => [
    c.id,
    {
      id: c.id,
      name: c.name,
      level: c.level as WcagLevel,
      version: c.version,
      en301549: `9.${c.id}`,
      understandingUrl: `${data.understandingBaseUrl}${c.slug}.html`,
      obsolete: "obsolete" in c && c.obsolete === true,
    },
  ]),
);

export const WCAG_STANDARD = data.standard;

export function getCriterion(id: string): Criterion | undefined {
  return byId.get(id);
}

/**
 * Turns axe tags such as "wcag111" or "wcag1410" into criterion ids ("1.1.1", "1.4.10").
 * Principle and guideline are always one digit; the rest is the criterion number.
 * Level tags such as "wcag2aa" or "wcag21a" contain letters and are ignored.
 */
export function criteriaFromAxeTags(tags: readonly string[]): string[] {
  const ids = new Set<string>();
  for (const tag of tags) {
    const match = /^wcag(\d)(\d)(\d{1,2})$/.exec(tag);
    if (match) ids.add(`${match[1]}.${match[2]}.${match[3]}`);
  }
  return [...ids].sort(compareCriterionIds);
}

export function compareCriterionIds(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** EN 301 549 clauses for a list of criterion ids, in the same order. */
export function en301549Clauses(criterionIds: readonly string[]): string[] {
  return criterionIds.map((id) => getCriterion(id)?.en301549 ?? `9.${id}`);
}
