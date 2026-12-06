import Link from "next/link";
import { ScanForm } from "@/components/scan-form";
import { getCurrentUser } from "@/lib/auth";
import { hasVerifiedSite } from "@/lib/sites";

export default async function HomePage() {
  const user = await getCurrentUser();
  const canCheck50 = user ? await hasVerifiedSite(user.id) : false;
  return (
    <div className="flex flex-col gap-8 py-8">
      <div className="flex flex-col gap-4">
        <h1 className="text-4xl font-semibold tracking-tight">Check your website for free</h1>
        <p className="max-w-2xl text-lg text-neutral-700 dark:text-neutral-300">
          Wayfix checks your pages against WCAG 2.2 AA on desktop and mobile, tests them with the
          keyboard, explains each problem in plain language, and shows exactly where it is on the
          page.
        </p>
      </div>
      <ScanForm canCheck50={canCheck50} />
      {!canCheck50 && (
        <p className="text-neutral-700 dark:text-neutral-300">
          Need to check more pages?{" "}
          <Link
            href={user ? "/sites" : "/sign-in?returnTo=/sites"}
            className="font-medium text-blue-700 underline dark:text-blue-300"
          >
            {user ? "Verify your site" : "Sign in and verify your site"}
          </Link>{" "}
          to check up to 50 at a time.
        </p>
      )}
    </div>
  );
}
