"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const MESSAGES: Record<string, string> = {
  queued: "Waiting for a free scanner…",
  crawling: "Finding pages…",
  scanning: "Opening the page and running the checks…",
  analysing: "Grouping the results and writing explanations…",
};

/**
 * Polls the audit until it finishes, then re-renders the server page with the report.
 * The status line is a polite live region, so screen readers hear each stage once.
 */
export function ScanProgress({
  auditId,
  initialStatus,
}: {
  auditId: string;
  initialStatus: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);

  useEffect(() => {
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/v1/audits/${auditId}`, { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const audit: { status: string } = await res.json();
        setStatus(audit.status);
        if (audit.status === "done" || audit.status === "failed") {
          clearInterval(timer);
          router.refresh();
        }
      } catch {
        // Keep polling: a dropped request is not a failed scan.
      }
    }, 1500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [auditId, router]);

  const done = status === "done" || status === "failed";
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-neutral-300 p-6 dark:border-neutral-700">
      <p role="status" className="text-lg font-medium">
        {done ? "Loading the report…" : (MESSAGES[status] ?? "Working…")}
      </p>
      <p className="text-sm text-neutral-700 dark:text-neutral-300">
        A single page usually takes 10 to 20 seconds. You can keep this page open; the report
        appears here when it is ready.
      </p>
    </div>
  );
}
