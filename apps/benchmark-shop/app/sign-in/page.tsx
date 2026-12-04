import type { Metadata } from "next";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold">Sign in</h1>
      <form className="mt-6 flex max-w-sm flex-col gap-4">
        <div className="flex flex-col">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            className="rounded border border-neutral-400 px-2 py-1"
          />
        </div>
        <div className="flex flex-col">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="rounded border border-neutral-400 px-2 py-1"
          />
        </div>
        <button type="submit" className="rounded bg-neutral-900 px-4 py-2 text-white">
          Sign in
        </button>
      </form>
    </>
  );
}
