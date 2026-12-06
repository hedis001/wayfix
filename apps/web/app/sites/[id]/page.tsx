import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { verificationMetaTag, verificationTxtValue } from "@wayfix/scanner/verify-site";
import { DeleteSiteButton, StartSiteAudit, VerifyButton } from "@/components/site-actions";
import { isUuid } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getSite, siteAudits } from "@/lib/sites";

export const metadata: Metadata = { title: "Site" };

const STATUS: Record<string, string> = {
  queued: "Waiting",
  crawling: "Running",
  scanning: "Running",
  analysing: "Running",
  done: "Done",
  failed: "Failed",
};

export default async function SitePage({ params }: PageProps<"/sites/[id]">) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?returnTo=/sites/${encodeURIComponent(id)}`);
  const site = isUuid(id) ? await getSite(user.id, id) : null;
  if (!site) notFound();
  const audits = await siteAudits(site.id);
  const host = new URL(site.origin).hostname;

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-2">
        <p>
          <Link href="/sites" className="font-medium text-blue-700 underline dark:text-blue-300">
            Your sites
          </Link>
        </p>
        <h1 className="break-all text-3xl font-semibold tracking-tight">{host}</h1>
        <p className="break-all text-neutral-700 dark:text-neutral-300">{site.origin}</p>
      </div>

      {site.verifiedAt ? (
        <section aria-labelledby="check-heading" className="flex flex-col gap-4">
          <h2 id="check-heading" className="text-xl font-semibold">
            Check this site
          </h2>
          <p>
            Verified {site.verificationMethod === "dns" ? "with a DNS record" : "with a meta tag"}.
            Wayfix follows links from the homepage and checks up to 50 pages, each on desktop and
            mobile.
          </p>
          <StartSiteAudit origin={site.origin} pageLimit={50} />
        </section>
      ) : (
        <section aria-labelledby="verify-heading" className="flex flex-col gap-4">
          <h2 id="verify-heading" className="text-xl font-semibold">
            Verify that you own this site
          </h2>
          <p>
            Checking many pages puts load on a site, so Wayfix first asks for proof that it is
            yours. Use either way below, then press “Check verification”.
          </p>
          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">Option 1: DNS record</h3>
            <p>
              Add a TXT record to the domain <strong className="break-all">{host}</strong> with this
              value:
            </p>
            <pre className="whitespace-pre-wrap break-all rounded bg-neutral-100 p-3 text-sm dark:bg-neutral-900">
              <code>{verificationTxtValue(site.verificationToken)}</code>
            </pre>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">Option 2: meta tag</h3>
            <p>
              Add this tag inside the <code>&lt;head&gt;</code> of your homepage, {site.origin}/:
            </p>
            <pre className="whitespace-pre-wrap break-all rounded bg-neutral-100 p-3 text-sm dark:bg-neutral-900">
              <code>{verificationMetaTag(site.verificationToken)}</code>
            </pre>
          </div>
          {site.lastCheckError && (
            <p className="text-sm text-neutral-700 dark:text-neutral-300">
              Last check: {site.lastCheckError}
            </p>
          )}
          <VerifyButton siteId={site.id} />
          <p className="text-sm text-neutral-700 dark:text-neutral-300">
            Until the site is verified you can still check up to 5 pages.
          </p>
          <StartSiteAudit origin={site.origin} pageLimit={5} />
        </section>
      )}

      <section aria-labelledby="history-heading" className="flex flex-col gap-4">
        <h2 id="history-heading" className="text-xl font-semibold">
          Recent checks
        </h2>
        {audits.length === 0 ? (
          <p>No checks yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {audits.map((audit) => (
              <li key={audit.id} className="flex flex-wrap gap-x-4">
                <Link
                  href={`/audits/${audit.id}`}
                  className="text-blue-700 underline underline-offset-2 dark:text-blue-300"
                >
                  {new Intl.DateTimeFormat("en-GB", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "UTC",
                  }).format(audit.createdAt)}{" "}
                  UTC
                </Link>
                <span>{STATUS[audit.status] ?? audit.status}</span>
                {audit.stats && (
                  <span>
                    {audit.stats.pages} {audit.stats.pages === 1 ? "page" : "pages"},{" "}
                    {audit.stats.violations} {audit.stats.violations === 1 ? "problem" : "problems"}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="remove-heading" className="flex flex-col gap-3">
        <h2 id="remove-heading" className="text-xl font-semibold">
          Remove
        </h2>
        <p>Past reports stay available at their addresses.</p>
        <DeleteSiteButton siteId={site.id} origin={site.origin} />
      </section>
    </div>
  );
}
