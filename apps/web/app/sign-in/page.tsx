import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { devLoginEnabled, getCurrentUser, githubConfig, safeReturnTo } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  denied: "You cancelled the sign-in on GitHub. Nothing was shared.",
  state: "The sign-in link expired or was opened in another browser. Please try again.",
  github: "GitHub could not confirm the sign-in. Please try again in a moment.",
  not_configured: "Sign-in with GitHub is not set up on this server yet.",
};

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const params = await searchParams;
  const returnTo = safeReturnTo(typeof params.returnTo === "string" ? params.returnTo : null);
  if (await getCurrentUser()) redirect(returnTo);

  const error = typeof params.error === "string" ? ERRORS[params.error] : undefined;
  const github = githubConfig() !== null;

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
        >
          {error}
        </p>
      )}
      <p className="text-lg text-neutral-700 dark:text-neutral-300">
        Checking a single page needs no account. Sign in to add your sites, verify that you own
        them, and check up to 50 pages at a time.
      </p>
      {github ? (
        <a
          href={`/api/auth/github?returnTo=${encodeURIComponent(returnTo)}`}
          className="inline-flex min-h-11 items-center justify-center self-start rounded-md bg-neutral-900 px-5 font-medium text-white hover:bg-neutral-700 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          Sign in with GitHub
        </a>
      ) : (
        <p className="text-sm text-neutral-700 dark:text-neutral-300">
          GitHub sign-in is not configured: set <code>GITHUB_CLIENT_ID</code> and{" "}
          <code>GITHUB_CLIENT_SECRET</code>.
        </p>
      )}
      <p className="text-sm text-neutral-700 dark:text-neutral-300">
        Wayfix only reads your public GitHub profile (name, username and picture). It does not get
        access to your repositories or email.
      </p>
      {devLoginEnabled() && (
        <form method="post" action="/api/auth/dev" className="flex flex-col gap-2">
          <input type="hidden" name="returnTo" value={returnTo} />
          <button
            type="submit"
            className="min-h-11 self-start rounded-md border border-neutral-500 px-5 font-medium"
          >
            Sign in as the local developer
          </button>
          <p className="text-sm text-neutral-700 dark:text-neutral-300">
            Development only (<code>AUTH_DEV_LOGIN=1</code>).
          </p>
        </form>
      )}
    </div>
  );
}
