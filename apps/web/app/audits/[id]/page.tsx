import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { plainRuleText } from "@wayfix/issues";
import { ImpactBadge } from "@/components/impact-badge";
import { ScanProgress } from "@/components/scan-progress";
import { getAudit, getIssues, type IssueWithExplanation } from "@/lib/audit-data";

export const metadata: Metadata = { title: "Accessibility report" };

export default async function AuditPage({ params }: PageProps<"/audits/[id]">) {
  const { id } = await params;
  const audit = await getAudit(id);
  if (!audit) notFound();

  const heading = (
    <div className="flex flex-col gap-2">
      <h1 className="text-3xl font-semibold tracking-tight">Accessibility report</h1>
      <p className="break-all text-neutral-700 dark:text-neutral-300">{audit.startUrl}</p>
    </div>
  );

  if (audit.status === "failed") {
    return (
      <div className="flex flex-col gap-6">
        {heading}
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-6 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
        >
          <h2 className="text-lg font-semibold">The page could not be checked</h2>
          <p className="mt-2">{audit.error ?? "Something went wrong while scanning this page."}</p>
        </div>
        <Link href="/" className="font-medium text-blue-700 underline dark:text-blue-300">
          Check another page
        </Link>
      </div>
    );
  }

  if (audit.status !== "done") {
    return (
      <div className="flex flex-col gap-6">
        {heading}
        <ScanProgress
          auditId={audit.id}
          initialStatus={audit.status}
          initialProgress={audit.progress ?? null}
          pageLimit={audit.pageLimit}
        />
      </div>
    );
  }

  const issues = await getIssues(audit.id);
  const pageCount = audit.stats?.pages ?? 1;
  const violations = issues.filter((i) => i.resultType === "violation");
  const needsReview = issues.filter((i) => i.resultType === "needs_review");
  const byImpact = audit.stats?.issuesByImpact ?? {
    critical: 0,
    serious: 0,
    moderate: 0,
    minor: 0,
  };

  return (
    <div className="flex flex-col gap-10">
      {heading}

      <section aria-labelledby="summary-heading" className="flex flex-col gap-4">
        <h2 id="summary-heading" className="text-xl font-semibold">
          Summary
        </h2>
        <p className="text-lg">
          {violations.length === 0
            ? "No problems were found by the automated checks."
            : `${violations.length} ${violations.length === 1 ? "problem" : "problems"} found${pageCount > 1 ? ` on ${pageCount} pages` : ""}, grouped by cause.`}{" "}
          {needsReview.length > 0 &&
            `${needsReview.length} more ${needsReview.length === 1 ? "item needs" : "items need"} a human check.`}
        </p>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(["critical", "serious", "moderate", "minor"] as const).map((impact) => (
            <div
              key={impact}
              className="rounded-lg border border-neutral-300 p-4 dark:border-neutral-700"
            >
              <dt className="text-sm capitalize text-neutral-700 dark:text-neutral-300">
                {impact}
              </dt>
              <dd className="text-2xl font-semibold">{byImpact[impact]}</dd>
            </div>
          ))}
        </dl>
        <p>
          <Link
            href={`/audits/${audit.id}/report`}
            className="font-medium text-blue-700 underline dark:text-blue-300"
          >
            Open the full report
          </Link>{" "}
          — a printable document with a plain-language summary for owners and managers, and
          technical details for developers.
        </p>
        <p className="text-sm text-neutral-700 dark:text-neutral-300">
          Automated checks find only part of all accessibility problems. Things like whether alt
          text is accurate, whether the reading order makes sense, or whether videos have captions
          still need a person to review.
        </p>
      </section>

      <IssueSection
        id="problems"
        title="Problems"
        auditId={audit.id}
        issues={violations}
        empty="No rule violations were detected on this page."
      />
      {needsReview.length > 0 && (
        <IssueSection
          id="review"
          title="Needs a human check"
          intro="The checks could not decide these automatically, for example text on a background image. Please review them."
          auditId={audit.id}
          issues={needsReview}
        />
      )}
    </div>
  );
}

function IssueSection({
  id,
  title,
  intro,
  auditId,
  issues,
  empty,
}: {
  id: string;
  title: string;
  intro?: string;
  auditId: string;
  issues: IssueWithExplanation[];
  empty?: string;
}) {
  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-4">
      <h2 id={`${id}-heading`} className="text-xl font-semibold">
        {title}
      </h2>
      {intro && <p className="text-neutral-700 dark:text-neutral-300">{intro}</p>}
      {issues.length === 0 ? (
        <p>{empty}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {issues.map((issue) => (
            <li
              key={issue.id}
              className="flex flex-col gap-2 rounded-lg border border-neutral-300 p-4 dark:border-neutral-700"
            >
              <h3 className="text-base font-semibold">
                <Link
                  href={`/audits/${auditId}/issues/${issue.id}`}
                  className="text-blue-700 underline decoration-1 underline-offset-2 hover:decoration-2 dark:text-blue-300"
                >
                  {issue.explanation?.headline ??
                    plainRuleText(issue.ruleId)?.headline ??
                    issue.title}
                  {issue.colorScheme === "dark" && " (in dark mode)"}
                </Link>
              </h3>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-700 dark:text-neutral-300">
                <ImpactBadge
                  impact={issue.impact}
                  needsReview={issue.resultType === "needs_review"}
                />
                <span>
                  {issue.occurrences} {issue.occurrences === 1 ? "occurrence" : "occurrences"}
                  {issue.pagesAffected > 1 && ` on ${issue.pagesAffected} pages`}
                </span>
                {issue.wcagCriteria.length > 0 && <span>WCAG {issue.wcagCriteria.join(", ")}</span>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
