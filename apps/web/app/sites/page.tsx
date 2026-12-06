import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AddSiteForm } from "@/components/site-actions";
import { getCurrentUser } from "@/lib/auth";
import { listSites } from "@/lib/sites";

export const metadata: Metadata = { title: "Your sites" };

export default async function SitesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in?returnTo=/sites");
  const sites = await listSites(user.id);

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Your sites</h1>
        <p className="max-w-2xl text-lg text-neutral-700 dark:text-neutral-300">
          Add a site and verify that you own it to check up to 50 pages at a time. Until then,
          checks stop at 5 pages.
        </p>
      </div>

      <section aria-labelledby="list-heading" className="flex flex-col gap-4">
        <h2 id="list-heading" className="text-xl font-semibold">
          Sites
        </h2>
        {sites.length === 0 ? (
          <p>You have not added a site yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {sites.map((site) => (
              <li
                key={site.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-300 p-4 dark:border-neutral-700"
              >
                <Link
                  href={`/sites/${site.id}`}
                  className="break-all font-medium text-blue-700 underline underline-offset-2 dark:text-blue-300"
                >
                  {site.origin}
                </Link>
                <span className="text-sm">{site.verifiedAt ? "Verified" : "Not verified yet"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="add-heading" className="flex flex-col gap-4">
        <h2 id="add-heading" className="text-xl font-semibold">
          Add a site
        </h2>
        <AddSiteForm />
      </section>
    </div>
  );
}
