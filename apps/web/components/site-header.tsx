import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";

export async function SiteHeader() {
  const user = await getCurrentUser();
  return (
    <header className="border-b border-neutral-200 print:hidden dark:border-neutral-800">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-4">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          Wayfix
        </Link>
        <nav aria-label="Account" className="ml-auto">
          <ul className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {user ? (
              <>
                <li>
                  <Link
                    href="/sites"
                    className="inline-block py-2 underline-offset-2 hover:underline"
                  >
                    Your sites
                  </Link>
                </li>
                <li className="text-sm text-neutral-700 dark:text-neutral-300">
                  Signed in as {user.login}
                </li>
                <li>
                  <form method="post" action="/api/auth/sign-out">
                    <button type="submit" className="py-2 underline underline-offset-2">
                      Sign out
                    </button>
                  </form>
                </li>
              </>
            ) : (
              <li>
                <Link href="/sign-in" className="inline-block py-2 underline underline-offset-2">
                  Sign in
                </Link>
              </li>
            )}
          </ul>
        </nav>
      </div>
    </header>
  );
}
