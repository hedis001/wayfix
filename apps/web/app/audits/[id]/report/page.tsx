// The full report: one printable document for two audiences. Part 1 is for owners and managers
// (plain language, priorities, effort); part 2 is for developers (rules, standards, selectors,
// HTML and how to fix). Printing it, or saving it as PDF, gives the same document.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  EFFORT_MEANING,
  IMPACT_MEANING,
  MANUAL_CHECKS,
  WCAG_STANDARD,
  compareCriterionIds,
  getCriterion,
  plainRuleText,
  type Impact,
} from "@wayfix/issues";
import { ImpactBadge } from "@/components/impact-badge";
import { PrintButton } from "@/components/print-button";
import { getFullReport, type FullReport } from "@/lib/audit-data";

export const metadata: Metadata = { title: "Full accessibility report" };

type ReportIssue = FullReport["issues"][number];

const IMPACTS: Impact[] = ["critical", "serious", "moderate", "minor"];
const TOP_PRIORITIES = 5;

/** The issue in words for non-experts: AI explanation first, then our own texts, then axe's. */
function plainText(issue: ReportIssue) {
  const ai = issue.explanation;
  const own = plainRuleText(issue.ruleId);
  const headline = ai?.headline ?? own?.headline ?? issue.title;
  return {
    headline: issue.colorScheme === "dark" ? `${headline} (in dark mode)` : headline,
    who: ai?.whoIsAffected ?? own?.who ?? [],
    why: ai?.explanation ?? own?.why ?? `${issue.description}.`,
    fix: ai?.howToFix ?? own?.fix ?? `${issue.title}.`,
  };
}

function formatDate(date: Date | null): string {
  if (!date) return "–";
  return `${new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(date)} UTC`;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function verdict(byImpact: Record<Impact, number>, total: number, pageCount: number): string {
  const it = pageCount > 1 ? "this site" : "this page";
  const It = pageCount > 1 ? "This site" : "This page";
  if (total === 0) {
    return `The automated checks found no problems on ${it}. That is a good sign, but it does not mean ${it} is fully accessible: the manual checks below still need a person.`;
  }
  if (byImpact.critical > 0) {
    return `Some visitors cannot use parts of ${it} at all. The critical problems below should be fixed first: they block people who rely on a screen reader, a keyboard or other assistive technology.`;
  }
  if (byImpact.serious > 0) {
    return `Visitors with disabilities can use ${it}, but some important tasks are very hard for them. Fixing the serious problems below will make the biggest difference.`;
  }
  return `${It} has no blocking problems, but it has issues that cause frustration for some visitors. They are usually quick to fix.`;
}

export default async function FullReportPage({ params }: PageProps<"/audits/[id]/report">) {
  const { id } = await params;
  const report = await getFullReport(id, { findingsPerIssue: 5 });
  if (!report || report.audit.status !== "done") notFound();

  const { audit, pages } = report;
  const violations = report.issues.filter((i) => i.resultType === "violation");
  const needsReview = report.issues.filter((i) => i.resultType === "needs_review");
  const byImpact: Record<Impact, number> = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  for (const issue of violations) byImpact[issue.impact ?? "minor"] += 1;
  const occurrences = violations.reduce((sum, i) => sum + i.occurrences, 0);

  // Who is affected, across all problems: group → number of problems, most affected first.
  const groups = new Map<string, number>();
  for (const issue of violations) {
    for (const group of plainText(issue).who) groups.set(group, (groups.get(group) ?? 0) + 1);
  }
  const affected = [...groups.entries()].sort((a, b) => b[1] - a[1]);

  const effort = { auto: 0, assisted: 0, manual: 0 };
  for (const issue of violations) effort[issue.fixability] += 1;

  // WCAG criteria with at least one failure, with the problems behind each.
  const failed = new Map<string, ReportIssue[]>();
  for (const issue of violations) {
    for (const cid of issue.wcagCriteria) failed.set(cid, [...(failed.get(cid) ?? []), issue]);
  }
  const failedIds = [...failed.keys()].sort(compareCriterionIds);
  const bestPractices = violations.filter((i) => i.wcagCriteria.length === 0);
  const page = pages[0];
  // Pages are stored once per viewport; the report counts and lists each address once.
  const distinctPages = [...new Map(pages.map((p) => [p.finalUrl ?? p.url, p] as const)).values()];
  const pageCount = distinctPages.length;
  const viewports = audit.stats?.viewports ?? [
    audit.stats?.viewport ?? page?.viewport ?? "desktop",
  ];
  const anchor = (issue: ReportIssue) => `issue-${issue.id}`;

  return (
    <article className="flex flex-col gap-12 print:gap-8 print:text-[11pt]">
      <header className="flex flex-col gap-4 border-b border-neutral-300 pb-8 dark:border-neutral-700">
        <nav aria-label="Breadcrumb" className="print:hidden">
          <Link
            href={`/audits/${audit.id}`}
            className="font-medium text-blue-700 underline dark:text-blue-300"
          >
            Back to the interactive report
          </Link>
        </nav>
        <p className="text-sm font-medium uppercase tracking-wide text-neutral-700 dark:text-neutral-300">
          Accessibility audit report
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">
          {(pageCount === 1 && page?.title) || new URL(audit.startUrl).hostname}
        </h1>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="font-medium">{pageCount > 1 ? "Start address" : "Address checked"}</dt>
          <dd className="break-all">{page?.finalUrl ?? audit.startUrl}</dd>
          <dt className="font-medium">Date</dt>
          <dd>{formatDate(audit.finishedAt)}</dd>
          <dt className="font-medium">Standards</dt>
          <dd>{WCAG_STANDARD} levels A and AA, and EN 301 549 (chapter 9)</dd>
          <dt className="font-medium">Scope</dt>
          <dd>
            {plural(pageCount, "page", "pages")}
            {pageCount > 1 ? " found by following links on the site" : ""}, automated checks only.
            See “What this report cannot tell you”.
          </dd>
        </dl>
        <div>
          <PrintButton />
        </div>
      </header>

      <nav aria-labelledby="contents-heading" className="flex flex-col gap-2">
        <h2 id="contents-heading" className="text-xl font-semibold">
          Contents
        </h2>
        <ol className="list-decimal pl-6">
          <li>
            <a href="#summary" className="text-blue-700 underline dark:text-blue-300">
              Summary for owners and managers
            </a>
          </li>
          <li>
            <a href="#technical" className="text-blue-700 underline dark:text-blue-300">
              Technical details for developers
            </a>
          </li>
          <li>
            <a href="#manual" className="text-blue-700 underline dark:text-blue-300">
              What this report cannot tell you
            </a>
          </li>
          <li>
            <a href="#glossary" className="text-blue-700 underline dark:text-blue-300">
              Glossary
            </a>
          </li>
        </ol>
      </nav>

      {/* Part 1 ------------------------------------------------------------------------- */}
      <section aria-labelledby="summary" className="flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium uppercase tracking-wide text-neutral-700 dark:text-neutral-300">
            Part 1 · No technical knowledge needed
          </p>
          <h2 id="summary" className="text-2xl font-semibold">
            Summary for owners and managers
          </h2>
        </div>

        <Block title="The short version" id="verdict">
          <p className="text-lg">{verdict(byImpact, violations.length, pageCount)}</p>
          <p>
            We found{" "}
            <strong>
              {plural(violations.length, "problem", "problems")} (
              {plural(occurrences, "place", "places")}
              {pageCount > 1 ? ` across ${plural(pageCount, "page", "pages")}` : " on the page"})
            </strong>
            . Problems are grouped by cause: fixing one usually fixes every place it appears.
            {needsReview.length > 0 &&
              ` ${plural(needsReview.length, "more item needs", "more items need")} a person to decide.`}
          </p>
        </Block>

        <Block title="How serious are the problems?" id="severity">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Problems by impact on visitors</caption>
            <thead className="border-b border-neutral-300 dark:border-neutral-700">
              <tr>
                <Th>Impact</Th>
                <Th>Problems</Th>
                <Th>What it means for visitors</Th>
              </tr>
            </thead>
            <tbody>
              {IMPACTS.map((impact) => (
                <tr key={impact} className="border-b border-neutral-200 dark:border-neutral-800">
                  <Td>
                    <ImpactBadge impact={impact} />
                  </Td>
                  <Td className="text-lg font-semibold">{byImpact[impact]}</Td>
                  <Td>{IMPACT_MEANING[impact]}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>

        {affected.length > 0 && (
          <Block title="Who is affected" id="who">
            <p>
              About one in four adults in the EU has a disability, and many more have temporary or
              age-related difficulties. These are the groups this page currently makes things harder
              for:
            </p>
            <ul className="flex flex-col gap-1">
              {affected.map(([group, count]) => (
                <li
                  key={group}
                  className="flex justify-between gap-4 border-b border-neutral-200 py-1 dark:border-neutral-800"
                >
                  <span>{group}</span>
                  <span className="text-neutral-700 dark:text-neutral-300">
                    {plural(count, "problem", "problems")}
                  </span>
                </li>
              ))}
            </ul>
          </Block>
        )}

        {violations.length > 0 && (
          <Block title="What to fix first" id="priorities">
            <p>
              The most important problems, by impact and by how often they appear. The rest are
              listed in part 2.
            </p>
            <ol className="flex flex-col gap-4">
              {violations.slice(0, TOP_PRIORITIES).map((issue, index) => {
                const text = plainText(issue);
                return (
                  <li
                    key={issue.id}
                    className="flex break-inside-avoid flex-col gap-2 rounded-lg border border-neutral-300 p-4 dark:border-neutral-700"
                  >
                    <h4 className="font-semibold">
                      {index + 1}. {text.headline}
                    </h4>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-700 dark:text-neutral-300">
                      <ImpactBadge impact={issue.impact} />
                      <span>
                        {plural(issue.occurrences, "place", "places")}
                        {issue.pagesAffected > 1
                          ? ` on ${plural(issue.pagesAffected, "page", "pages")}`
                          : ""}
                      </span>
                      <span>{EFFORT_MEANING[issue.fixability].label}</span>
                    </div>
                    <p>{text.why}</p>
                    {text.who.length > 0 && (
                      <p className="text-sm">
                        <span className="font-medium">Affects:</span> {text.who.join(", ")}
                      </p>
                    )}
                    <p className="text-sm">
                      <a
                        href={`#${anchor(issue)}`}
                        className="text-blue-700 underline dark:text-blue-300"
                      >
                        Technical details for this problem
                      </a>
                    </p>
                  </li>
                );
              })}
            </ol>
          </Block>
        )}

        {violations.length > 0 && (
          <Block title="How much work is it?" id="effort">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Problems by the effort needed to fix them</caption>
              <thead className="border-b border-neutral-300 dark:border-neutral-700">
                <tr>
                  <Th>Effort</Th>
                  <Th>Problems</Th>
                  <Th>What it involves</Th>
                </tr>
              </thead>
              <tbody>
                {(["auto", "assisted", "manual"] as const).map((key) => (
                  <tr key={key} className="border-b border-neutral-200 dark:border-neutral-800">
                    <Td className="font-medium">{EFFORT_MEANING[key].label}</Td>
                    <Td className="text-lg font-semibold">{effort[key]}</Td>
                    <Td>{EFFORT_MEANING[key].detail}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Block>
        )}

        <Block title="Why this matters" id="law">
          <p>
            Since 28 June 2025 the European Accessibility Act requires many businesses selling
            products and services online in the EU, such as e-commerce, banking and transport, to
            make their websites accessible. The reference standard, EN 301 549, uses the WCAG
            success criteria at levels A and AA, which is what this report checks against. Beyond
            the law, accessible pages are easier for everyone to use and tend to rank and convert
            better.
          </p>
          <p className="text-sm text-neutral-700 dark:text-neutral-300">
            This report is not legal advice and does not certify compliance. Automated checks find
            only part of all accessibility problems.
          </p>
        </Block>
      </section>

      {/* Part 2 ------------------------------------------------------------------------- */}
      <section aria-labelledby="technical" className="flex flex-col gap-8 print:break-before-page">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium uppercase tracking-wide text-neutral-700 dark:text-neutral-300">
            Part 2 · For developers and accessibility specialists
          </p>
          <h2 id="technical" className="text-2xl font-semibold">
            Technical details for developers
          </h2>
        </div>

        <Block title="Method" id="method">
          <dl className="grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="font-medium">Engine</dt>
            <dd>
              axe-core{audit.stats?.axeVersion ? ` ${audit.stats.axeVersion}` : ""} in Chromium,
              rule sets wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa and best-practice
            </dd>
            <dt className="font-medium">{viewports.length > 1 ? "Viewports" : "Viewport"}</dt>
            <dd>
              {viewports
                .map((v) => (v === "mobile" ? "mobile, 390 × 844" : "desktop, 1280 × 800"))
                .join("; ")}
            </dd>
            {audit.stats?.viewports && (
              <>
                <dt className="font-medium">Keyboard</dt>
                <dd>
                  Tab-key walk through every page ({viewports[0]}): focus visibility (pixel
                  comparison with and without focus), focus hidden by sticky content, focus order,
                  keyboard traps, click-only controls and skip links
                  {audit.stats.keyboardIncomplete
                    ? `. The walk could not finish on ${plural(audit.stats.keyboardIncomplete, "page", "pages")} (trap, modal dialog or time limit)`
                    : ""}
                </dd>
                <dt className="font-medium">Dark mode</dt>
                <dd>
                  {audit.stats.darkModePages
                    ? `Colour contrast re-checked with the dark colour scheme on ${plural(audit.stats.darkModePages, "page", "pages")} that support it`
                    : "The pages do not change with the dark colour scheme, so it was not checked separately"}
                </dd>
              </>
            )}
            {audit.stats?.crawl && (
              <>
                <dt className="font-medium">Crawl</dt>
                <dd>
                  Up to {plural(audit.pageLimit, "page", "pages")}, same site, at most 3 links deep,
                  robots.txt respected
                  {audit.stats.crawl.usedSitemap ? ", sitemap.xml read" : ""}.{" "}
                  {audit.stats.crawl.skippedAsTemplate > 0 &&
                    `${plural(audit.stats.crawl.skippedAsTemplate, "page was", "pages were")} skipped as repeats of a page type already checked (for example, other product pages). `}
                  {audit.stats.crawl.skippedByRobots > 0 &&
                    `${plural(audit.stats.crawl.skippedByRobots, "page was", "pages were")} excluded by robots.txt. `}
                  {audit.stats.crawl.pagesFailed > 0 &&
                    `${plural(audit.stats.crawl.pagesFailed, "page", "pages")} could not be loaded.`}
                </dd>
              </>
            )}
            <dt className="font-medium">Pages</dt>
            <dd>
              {distinctPages.map((p) => (
                <span key={p.id} className="block break-all">
                  {p.finalUrl ?? p.url} (HTTP {p.statusCode ?? "–"})
                </span>
              ))}
            </dd>
            <dt className="font-medium">Grouping</dt>
            <dd>
              Findings are grouped into issues by rule and element signature (tag, stable classes,
              role, key attributes, landmark path), across pages and viewports, so a shared
              component counts once. Page-structure rules form one issue each.
            </dd>
            <dt className="font-medium">Results</dt>
            <dd>
              {plural(violations.length, "issue", "issues")} from{" "}
              {plural(occurrences, "finding", "findings")};{" "}
              {plural(needsReview.length, "item", "items")} needing review (axe “incomplete”)
            </dd>
            <dt className="font-medium">Audit ID</dt>
            <dd>
              <code>{audit.id}</code>
            </dd>
          </dl>
        </Block>

        <Block title="WCAG and EN 301 549 overview" id="criteria">
          {failedIds.length === 0 ? (
            <p>No WCAG success criterion failed the automated checks.</p>
          ) : (
            <>
              <p>
                {plural(failedIds.length, "success criterion", "success criteria")} failed at least
                one automated check.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Failed WCAG success criteria</caption>
                  <thead className="border-b border-neutral-300 dark:border-neutral-700">
                    <tr>
                      <Th>WCAG criterion</Th>
                      <Th>Level</Th>
                      <Th>EN 301 549</Th>
                      <Th>Issues</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {failedIds.map((cid) => {
                      const c = getCriterion(cid);
                      return (
                        <tr
                          key={cid}
                          className="border-b border-neutral-200 align-top dark:border-neutral-800"
                        >
                          <Td>
                            {cid} {c?.name}
                          </Td>
                          <Td>{c?.level ?? "–"}</Td>
                          <Td>{c?.en301549 ?? `9.${cid}`}</Td>
                          <Td>
                            <ul>
                              {(failed.get(cid) ?? []).map((issue) => (
                                <li key={issue.id}>
                                  <a
                                    href={`#${anchor(issue)}`}
                                    className="inline-block py-1 text-blue-700 underline dark:text-blue-300"
                                  >
                                    {issue.ruleId}
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {bestPractices.length > 0 && (
            <p className="text-sm">
              Best practices not tied to a criterion:{" "}
              {bestPractices.map((issue, i) => (
                <span key={issue.id}>
                  {i > 0 && ", "}
                  <a
                    href={`#${anchor(issue)}`}
                    className="text-blue-700 underline dark:text-blue-300"
                  >
                    {issue.ruleId}
                  </a>
                </span>
              ))}
              .
            </p>
          )}
        </Block>

        <Block title="Issues" id="issues">
          {violations.length === 0 ? (
            <p>No rule violations were detected.</p>
          ) : (
            <ol className="flex flex-col gap-8">
              {violations.map((issue, index) => (
                <TechnicalIssue
                  key={issue.id}
                  issue={issue}
                  number={index + 1}
                  id={anchor(issue)}
                />
              ))}
            </ol>
          )}
        </Block>

        {needsReview.length > 0 && (
          <Block title="Needs a human check" id="review">
            <p>
              axe could not decide these automatically, for example text over an image or a
              gradient. Check each one by hand.
            </p>
            <ol className="flex flex-col gap-8">
              {needsReview.map((issue, index) => (
                <TechnicalIssue
                  key={issue.id}
                  issue={issue}
                  number={index + 1}
                  id={anchor(issue)}
                  needsReview
                />
              ))}
            </ol>
          </Block>
        )}
      </section>

      {/* Part 3 ------------------------------------------------------------------------- */}
      <section aria-labelledby="manual" className="flex flex-col gap-6 print:break-before-page">
        <h2 id="manual" className="text-2xl font-semibold">
          What this report cannot tell you
        </h2>
        <p>
          Automated checks reliably find missing labels, missing text descriptions, low contrast and
          broken structure. They cannot judge meaning, usability or anything that needs a person to
          watch, listen or interact. Ask someone to go through these questions on the page:
        </p>
        <ol className="flex flex-col gap-4">
          {MANUAL_CHECKS.map((check) => (
            <li key={check.question} className="flex break-inside-avoid flex-col gap-1">
              <h3 className="font-semibold">
                <span aria-hidden="true">☐ </span>
                {check.question}
              </h3>
              <p>{check.how}</p>
              <p className="text-sm text-neutral-700 dark:text-neutral-300">
                WCAG {check.criteria.join(", ")}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="glossary" className="flex flex-col gap-4">
        <h2 id="glossary" className="text-2xl font-semibold">
          Glossary
        </h2>
        <dl className="flex flex-col gap-3">
          {GLOSSARY.map(([term, definition]) => (
            <div key={term} className="break-inside-avoid">
              <dt className="font-semibold">{term}</dt>
              <dd>{definition}</dd>
            </div>
          ))}
        </dl>
      </section>
    </article>
  );
}

function TechnicalIssue({
  issue,
  number,
  id,
  needsReview = false,
}: {
  issue: ReportIssue;
  number: number;
  id: string;
  needsReview?: boolean;
}) {
  const text = plainText(issue);
  const hidden = issue.occurrences - issue.findings.length;
  // axe's failure summary is usually identical for every occurrence: show it once.
  const summaries = new Set(issue.findings.map((f) => f.failureSummary ?? ""));
  const [onlySummary] = summaries;
  const sharedSummary = summaries.size === 1 && onlySummary ? onlySummary : null;
  return (
    <li
      id={id}
      className="flex scroll-mt-6 flex-col gap-4 border-t border-neutral-300 pt-6 dark:border-neutral-700"
    >
      <div className="flex flex-col gap-2 break-inside-avoid">
        <h4 className="text-lg font-semibold">
          {number}. {text.headline}
        </h4>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-700 dark:text-neutral-300">
          <ImpactBadge impact={issue.impact} needsReview={needsReview} />
          <span>
            {plural(issue.occurrences, "occurrence", "occurrences")}
            {issue.pagesAffected > 1 ? ` on ${plural(issue.pagesAffected, "page", "pages")}` : ""}
          </span>
          <span>Fix: {EFFORT_MEANING[issue.fixability].label.toLowerCase()}</span>
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="font-medium">Rule</dt>
          <dd>
            <code>{issue.ruleId}</code>: {issue.title}
            {issue.helpUrl && (
              <>
                {" "}
                (
                <a href={issue.helpUrl} className="text-blue-700 underline dark:text-blue-300">
                  documentation
                </a>
                )
              </>
            )}
          </dd>
          <dt className="font-medium">WCAG</dt>
          <dd>
            {issue.wcagCriteria.length === 0
              ? "Best practice"
              : issue.wcagCriteria
                  .map((cid) => {
                    const c = getCriterion(cid);
                    return c ? `${cid} ${c.name} (${c.level})` : cid;
                  })
                  .join("; ")}
          </dd>
          {issue.en301549Clauses.length > 0 && (
            <>
              <dt className="font-medium">EN 301 549</dt>
              <dd>{issue.en301549Clauses.join(", ")}</dd>
            </>
          )}
        </dl>
        <p>
          <span className="font-medium">How to fix: </span>
          {text.fix}
        </p>
        {sharedSummary && (
          <p className="whitespace-pre-line text-sm text-neutral-700 dark:text-neutral-300">
            <span className="font-medium">What the check found: </span>
            {sharedSummary}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h5 className="font-medium">
          Where it occurs
          {hidden > 0 && (
            <span className="font-normal text-neutral-700 dark:text-neutral-300">
              {" "}
              (first {issue.findings.length} of {issue.occurrences})
            </span>
          )}
        </h5>
        <ol className="flex flex-col gap-3">
          {issue.findings.map((finding) => (
            <li
              key={finding.id}
              className="flex break-inside-avoid flex-col gap-2 rounded-md bg-neutral-100 p-3 text-sm dark:bg-neutral-900"
            >
              <p className="break-all">
                <span className="font-medium">Page: </span>
                {finding.pageUrl}{" "}
                <span className="text-neutral-700 dark:text-neutral-300">
                  ({finding.viewport}
                  {finding.colorScheme === "dark" ? ", dark mode" : ""})
                </span>
              </p>
              <p>
                <span className="font-medium">Selector: </span>
                <code className="break-all">{finding.selector}</code>
              </p>
              <div className="flex flex-wrap items-start gap-3">
                {finding.cropKey && (
                  // eslint-disable-next-line @next/next/no-img-element -- private, already-sized crop
                  <img
                    src={`/api/v1/findings/${finding.id}/crop`}
                    alt={`Close-up of the element ${finding.selector}`}
                    className="max-h-24 w-auto max-w-48 rounded border border-neutral-300 bg-white dark:border-neutral-700"
                  />
                )}
                <pre className="min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap break-all rounded bg-white p-2 text-xs dark:bg-neutral-950">
                  <code>{finding.htmlSnippet}</code>
                </pre>
              </div>
              {finding.failureSummary && !sharedSummary && (
                <p className="whitespace-pre-line text-xs text-neutral-700 dark:text-neutral-300">
                  {finding.failureSummary}
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>
    </li>
  );
}

function Block({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-3">
      <h3 id={`${id}-heading`} className="text-xl font-semibold break-after-avoid">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Th({ children }: { children: ReactNode }) {
  return (
    <th scope="col" className="py-2 pr-4 font-semibold">
      {children}
    </th>
  );
}

function Td({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <td className={`py-2 pr-4 align-top ${className}`}>{children}</td>;
}

const GLOSSARY: [string, string][] = [
  [
    "WCAG",
    "Web Content Accessibility Guidelines, the international standard for accessible websites, published by the W3C. Level A is the minimum; level AA is what laws usually require.",
  ],
  [
    "EN 301 549",
    "The European standard for accessible information technology. Its chapter 9 applies the WCAG success criteria to websites.",
  ],
  [
    "European Accessibility Act (EAA)",
    "EU law that, since 28 June 2025, requires many products and services, including online shops and banking, to be accessible.",
  ],
  [
    "Screen reader",
    "Software that reads the screen aloud or in braille, used by blind and many low-vision people. Examples: NVDA, JAWS, VoiceOver.",
  ],
  [
    "Landmark",
    "A named area of a page, such as header, navigation, main content or footer, that screen reader users can jump between.",
  ],
  [
    "Contrast ratio",
    "How different the text colour is from its background, from 1:1 (same colour) to 21:1 (black on white). WCAG asks for at least 4.5:1 for normal text.",
  ],
  [
    "Alt text",
    "A short text description of an image, read out by screen readers and shown when the image cannot load.",
  ],
  [
    "Selector",
    "A short code that points to one element on the page, so a developer can find it in the source.",
  ],
  [
    "Needs a human check",
    "Something the automated checks could not decide, for example text over a photo. A person needs to look.",
  ],
];
