import { fingerprint, type ElementSignature } from "./fingerprint.ts";
import { fixabilityOf, type Fixability } from "./fixability.ts";
import { isKeyJourney, mostSevereImpact, severityScore, type Impact } from "./severity.ts";
import { criteriaFromAxeTags, en301549Clauses } from "./wcag.ts";

/** One rule result on one element on one page in one viewport. */
export type FindingInput = {
  /** Caller's own key, returned on the grouped finding (e.g. an index into the scan result). */
  key: string;
  ruleId: string;
  /** "violation" fails a rule; "needs_review" is axe's "incomplete": a human must decide. */
  resultType: "violation" | "needs_review";
  impact: Impact | null;
  tags: string[];
  help: string;
  pageUrl: string;
  element: (ElementSignature & { inForm: boolean }) | null;
  /** Dark-mode findings form their own issues: the fix is in different styles. */
  colorScheme?: "light" | "dark";
};

export type GroupedIssue = {
  fingerprint: string;
  ruleId: string;
  resultType: FindingInput["resultType"];
  colorScheme: "light" | "dark";
  impact: Impact | null;
  title: string;
  wcagCriteria: string[];
  en301549Clauses: string[];
  fixability: Fixability;
  severity: number;
  occurrences: number;
  pagesAffected: number;
  findingKeys: string[];
};

/**
 * Rules about the page's overall structure rather than one component: every element they flag
 * is a symptom of the same fix (add landmarks, a main heading, a skip link...), so all their
 * findings form one issue instead of one per element signature.
 */
export const PAGE_STRUCTURE_RULES: ReadonlySet<string> = new Set([
  "region",
  "bypass",
  "landmark-one-main",
  "landmark-no-duplicate-main",
  "landmark-no-duplicate-banner",
  "landmark-no-duplicate-contentinfo",
  "landmark-unique",
  "page-has-heading-one",
  "heading-order",
  "html-has-lang",
  "html-lang-valid",
  "document-title",
  "meta-viewport",
  "meta-viewport-large",
  "kbd-skip-link",
  "kbd-focus-order",
]);

/** The issue a finding belongs to; the worker uses it to cap crops per issue while scanning. */
export function issueFingerprint(
  finding: Pick<FindingInput, "ruleId" | "resultType" | "colorScheme" | "element">,
): string {
  // A violation and a "needs review" of the same rule are different questions for the user.
  const element = PAGE_STRUCTURE_RULES.has(finding.ruleId) ? null : finding.element;
  const scheme = finding.colorScheme === "dark" ? ":dark" : "";
  return fingerprint(`${finding.ruleId}:${finding.resultType}${scheme}`, element);
}

/**
 * Groups findings into issues by fingerprint, then scores each issue.
 * Sorted by severity, then occurrences, as the report shows them.
 */
export function groupFindings(findings: readonly FindingInput[]): GroupedIssue[] {
  const groups = new Map<string, FindingInput[]>();
  for (const finding of findings) {
    const fp = issueFingerprint(finding);
    const list = groups.get(fp);
    if (list) list.push(finding);
    else groups.set(fp, [finding]);
  }

  const issues: GroupedIssue[] = [];
  for (const [fp, members] of groups) {
    const [first] = members;
    if (!first) continue;
    const pagesAffected = new Set(members.map((m) => m.pageUrl)).size;
    const impact = mostSevereImpact(members.map((m) => m.impact));
    const keyJourney = members.some((m) =>
      isKeyJourney({
        pageUrl: m.pageUrl,
        landmarks: m.element?.landmarks ?? [],
        inForm: m.element?.inForm ?? false,
      }),
    );
    const wcagCriteria = criteriaFromAxeTags(first.tags);
    issues.push({
      fingerprint: fp,
      ruleId: first.ruleId,
      resultType: first.resultType,
      colorScheme: first.colorScheme ?? "light",
      impact,
      title: first.help,
      wcagCriteria,
      en301549Clauses: en301549Clauses(wcagCriteria),
      fixability: fixabilityOf(first.ruleId),
      severity: severityScore({ impact, keyJourney, pagesAffected }),
      occurrences: members.length,
      pagesAffected,
      findingKeys: members.map((m) => m.key),
    });
  }

  return issues.sort(
    (a, b) =>
      Number(a.resultType === "needs_review") - Number(b.resultType === "needs_review") ||
      b.severity - a.severity ||
      b.occurrences - a.occurrences ||
      a.ruleId.localeCompare(b.ruleId),
  );
}
