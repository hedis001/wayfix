import { ScanForm } from "@/components/scan-form";

export default function HomePage() {
  return (
    <div className="flex flex-col gap-8 py-8">
      <div className="flex flex-col gap-4">
        <h1 className="text-4xl font-semibold tracking-tight">Check a page for free</h1>
        <p className="max-w-2xl text-lg text-neutral-700 dark:text-neutral-300">
          Wayfix checks a web page against WCAG 2.2 AA, explains each problem in plain language, and
          shows exactly where it is on the page.
        </p>
      </div>
      <ScanForm />
    </div>
  );
}
