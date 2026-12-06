import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCriterion, plainRuleText } from "@wayfix/issues";
import { ElementHighlighter } from "@/components/element-highlighter";
import { ImpactBadge } from "@/components/impact-badge";
import { getIssue } from "@/lib/audit-data";

export async function generateMetadata({
  params,
}: PageProps<"/audits/[id]/issues/[issueId]">): Promise<Metadata> {
  const { issueId } = await params;
  const issue = await getIssue(issueId);
  return { title: issue?.explanation?.headline ?? issue?.title ?? "Issue" };
}

/** Findings shown in full; the rest are counted. Keeps very repetitive issues readable. */
const MAX_SHOWN = 25;

export default async function IssuePage({ params }: PageProps<"/audits/[id]/issues/[issueId]">) {
  const { id, issueId } = await params;
  const issue = await getIssue(issueId);
  if (!issue || issue.auditId !== id) notFound();

  const explanation = issue.explanation;
  const shown = issue.findings.slice(0, MAX_SHOWN);

  return (
    <article className="flex flex-col gap-10">
      <nav aria-label="Breadcrumb">
        <Link
          href={`/audits/${id}`}
          className="font-medium text-blue-700 underline dark:text-blue-300"
        >
          Back to the report
        </Link>
      </nav>

      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">
          {explanation?.headline ?? plainRuleText(issue.ruleId)?.headline ?? issue.title}
          {issue.colorScheme === "dark" && " (in dark mode)"}
        </h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-neutral-700 dark:text-neutral-300">
          <ImpactBadge impact={issue.impact} needsReview={issue.resultType === "needs_review"} />
          <span>
            {issue.occurrences} {issue.occurrences === 1 ? "occurrence" : "occurrences"}
          </span>
        </div>
      </header>

      {explanation ? (
        <>
          <section aria-labelledby="who-heading" className="flex flex-col gap-2">
            <h2 id="who-heading" className="text-xl font-semibold">
              Who is affected
            </h2>
            <ul className="list-disc pl-6">
              {explanation.whoIsAffected.map((group) => (
                <li key={group}>{group}</li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="why-heading" className="flex flex-col gap-2">
            <h2 id="why-heading" className="text-xl font-semibold">
              Why it matters
            </h2>
            <p>{explanation.explanation}</p>
          </section>
          <section aria-labelledby="fix-heading" className="flex flex-col gap-2">
            <h2 id="fix-heading" className="text-xl font-semibold">
              How to fix it
            </h2>
            <p>{explanation.howToFix}</p>
          </section>
        </>
      ) : (
        <section aria-labelledby="why-heading" className="flex flex-col gap-2">
          <h2 id="why-heading" className="text-xl font-semibold">
            What the check found
          </h2>
          <p>{issue.description}.</p>
        </section>
      )}

      <section aria-labelledby="standards-heading" className="flex flex-col gap-3">
        <h2 id="standards-heading" className="text-xl font-semibold">
          Standards
        </h2>
        {issue.wcagCriteria.length === 0 ? (
          <p>This is a best practice: it is not tied to a single WCAG success criterion.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">WCAG success criteria and EN 301 549 clauses</caption>
              <thead className="border-b border-neutral-300 dark:border-neutral-700">
                <tr>
                  <th scope="col" className="py-2 pr-4">
                    WCAG criterion
                  </th>
                  <th scope="col" className="py-2 pr-4">
                    Level
                  </th>
                  <th scope="col" className="py-2 pr-4">
                    EN 301 549
                  </th>
                </tr>
              </thead>
              <tbody>
                {issue.wcagCriteria.map((cid) => {
                  const c = getCriterion(cid);
                  return (
                    <tr key={cid} className="border-b border-neutral-200 dark:border-neutral-800">
                      <td className="py-2 pr-4">
                        {c ? (
                          <a
                            href={c.understandingUrl}
                            className="text-blue-700 underline dark:text-blue-300"
                          >
                            {cid} {c.name}
                          </a>
                        ) : (
                          cid
                        )}
                      </td>
                      <td className="py-2 pr-4">{c?.level ?? "–"}</td>
                      <td className="py-2 pr-4">{c?.en301549 ?? `9.${cid}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-sm text-neutral-700 dark:text-neutral-300">
          Rule <code>{issue.ruleId}</code>
          {issue.helpUrl && (
            <>
              {" "}
              ·{" "}
              <a href={issue.helpUrl} className="text-blue-700 underline dark:text-blue-300">
                rule documentation
              </a>
            </>
          )}
        </p>
      </section>

      <section aria-labelledby="where-heading" className="flex flex-col gap-6">
        <h2 id="where-heading" className="text-xl font-semibold">
          Where it occurs
        </h2>
        {issue.findings.length > MAX_SHOWN && (
          <p>
            Showing {MAX_SHOWN} of {issue.findings.length} occurrences. They share one cause, so one
            fix usually resolves them all.
          </p>
        )}
        <ol className="flex flex-col gap-8">
          {shown.map((finding, index) => (
            <li
              key={finding.id}
              className="flex flex-col gap-3 border-t border-neutral-200 pt-6 dark:border-neutral-800"
            >
              <h3 className="font-semibold">
                Occurrence {index + 1}
                <span className="font-normal text-neutral-700 dark:text-neutral-300">
                  {" "}
                  on {finding.page.title || finding.page.url} ({finding.viewport}
                  {finding.colorScheme === "dark" ? ", dark mode" : ""})
                </span>
              </h3>
              {finding.cropKey && (
                // eslint-disable-next-line @next/next/no-img-element -- private, already-sized crop
                <img
                  src={`/api/v1/findings/${finding.id}/crop`}
                  alt={`Close-up of the affected element: ${finding.selector}`}
                  className="max-h-48 w-auto self-start rounded border border-neutral-300 dark:border-neutral-700"
                />
              )}
              <pre className="overflow-x-auto rounded bg-neutral-100 p-3 text-sm dark:bg-neutral-900">
                <code>{finding.htmlSnippet}</code>
              </pre>
              {finding.failureSummary && (
                <p className="whitespace-pre-line text-sm text-neutral-700 dark:text-neutral-300">
                  {finding.failureSummary}
                </p>
              )}
              {finding.bbox &&
              finding.page.screenshotKey &&
              finding.page.screenshotWidth &&
              finding.page.screenshotHeight ? (
                <details>
                  <summary className="min-h-11 cursor-pointer py-2 font-medium">
                    Show it on the page
                  </summary>
                  <ElementHighlighter
                    src={`/api/v1/pages/${finding.page.id}/screenshot`}
                    width={finding.page.screenshotWidth}
                    height={finding.page.screenshotHeight}
                    box={finding.bbox}
                    selector={finding.selector}
                  />
                </details>
              ) : (
                <p className="text-sm">
                  Selector: <code className="break-all">{finding.selector}</code>
                </p>
              )}
            </li>
          ))}
        </ol>
      </section>
    </article>
  );
}
