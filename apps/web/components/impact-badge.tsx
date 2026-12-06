const STYLES: Record<string, string> = {
  critical: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  serious: "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
  moderate: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  minor: "bg-neutral-200 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100",
  review: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
};

const LABELS: Record<string, string> = {
  critical: "Critical",
  serious: "Serious",
  moderate: "Moderate",
  minor: "Minor",
  review: "Needs a human check",
};

/** Impact as text, never colour alone (WCAG 1.4.1). */
export function ImpactBadge({
  impact,
  needsReview,
}: {
  impact: string | null;
  needsReview?: boolean;
}) {
  const key = needsReview ? "review" : (impact ?? "minor");
  return (
    <span
      className={`inline-block rounded px-2 py-0.5 text-sm font-medium ${STYLES[key] ?? STYLES.minor}`}
    >
      {LABELS[key] ?? key}
    </span>
  );
}
