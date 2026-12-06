"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type Progress = { stage: string; pagesFound: number; pagesDone: number; currentUrl?: string };

const MESSAGES: Record<string, string> = {
  queued: "Waiting for a free scanner…",
  crawling: "Reading the site's robots.txt and sitemap…",
  scanning: "Opening pages and running the checks…",
  analysing: "Grouping the results and writing explanations…",
};

/**
 * Follows the audit's progress stream until it finishes, then re-renders the server page with
 * the report. The stage line is a polite live region, so screen readers hear each stage once;
 * page counts update visually without being announced every time.
 */
export function ScanProgress({
  auditId,
  initialStatus,
  initialProgress,
  pageLimit,
}: {
  auditId: string;
  initialStatus: string;
  initialProgress: Progress | null;
  pageLimit: number;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [progress, setProgress] = useState<Progress | null>(initialProgress);

  useEffect(() => {
    const source = new EventSource(`/api/v1/audits/${auditId}/events`);
    source.addEventListener("progress", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent<string>).data) as {
          status: string;
          progress: Progress | null;
        };
        setStatus(data.status);
        setProgress(data.progress);
      } catch {
        // Ignore a malformed event; the next one replaces it.
      }
    });
    source.addEventListener("done", () => {
      source.close();
      setStatus("done");
      router.refresh();
    });
    return () => source.close();
  }, [auditId, router]);

  const done = status === "done" || status === "failed";
  const multiPage = pageLimit > 1;
  const total = Math.max(progress?.pagesFound ?? 0, progress?.pagesDone ?? 0, 1);
  const checked = progress?.pagesDone ?? 0;

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-neutral-300 p-6 dark:border-neutral-700">
      <p role="status" className="text-lg font-medium">
        {done ? "Loading the report…" : (MESSAGES[status] ?? "Working…")}
      </p>
      {multiPage && !done && status !== "queued" && (
        <div className="flex flex-col gap-2">
          <label htmlFor="scan-progress" className="text-sm font-medium">
            Pages checked: {checked} of {total === 1 && checked === 0 ? "…" : total}
          </label>
          <progress
            id="scan-progress"
            value={checked}
            max={total}
            className="h-2 w-full accent-blue-700"
          />
          {progress?.currentUrl && (
            <p className="break-all text-sm text-neutral-700 dark:text-neutral-300">
              Last checked: {progress.currentUrl}
            </p>
          )}
        </div>
      )}
      <p className="text-sm text-neutral-700 dark:text-neutral-300">
        {multiPage
          ? "Each page is checked on desktop and mobile, with the keyboard, and in dark mode when the site has one. Larger sites take a few minutes; you can keep this page open and the report appears here when it is ready."
          : "A single page usually takes 10 to 20 seconds. You can keep this page open; the report appears here when it is ready."}
      </p>
    </div>
  );
}
