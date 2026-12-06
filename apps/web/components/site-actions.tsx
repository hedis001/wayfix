"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

const buttonClass =
  "min-h-11 rounded-md bg-blue-700 px-5 font-medium text-white hover:bg-blue-800 aria-disabled:cursor-progress aria-disabled:opacity-80";

async function readError(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null);
  return data?.error?.message ?? fallback;
}

/** Adds a site, then opens its page with the verification instructions. */
export function AddSiteForm() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const url = new FormData(event.currentTarget).get("site")?.toString().trim() ?? "";
    if (!url) {
      setError("Enter your site's address, for example shop.example.com.");
      inputRef.current?.focus();
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/sites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (!res.ok) {
        setError(await readError(res, "The site could not be added. Please try again."));
        setPending(false);
        inputRef.current?.focus();
        return;
      }
      const site: { id: string } = await res.json();
      router.push(`/sites/${site.id}`);
    } catch {
      setError("The site could not be added. Check your connection and try again.");
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      <label htmlFor="site" className="font-medium">
        Site address
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          ref={inputRef}
          id="site"
          name="site"
          type="text"
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          placeholder="shop.example.com"
          aria-describedby={error ? "site-error" : undefined}
          aria-invalid={error ? true : undefined}
          className="min-h-11 flex-1 rounded-md border border-neutral-500 bg-white px-3 text-base text-neutral-900 placeholder:text-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-400"
        />
        <button type="submit" aria-disabled={pending} className={buttonClass}>
          {pending ? "Adding…" : "Add site"}
        </button>
      </div>
      <p
        id="site-error"
        role="alert"
        className="text-sm font-medium text-red-800 dark:text-red-300"
      >
        {error}
      </p>
    </form>
  );
}

/** Checks the DNS record and meta tag now, and shows the result. */
export function VerifyButton({ siteId }: { siteId: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function verify() {
    if (pending) return;
    setPending(true);
    setMessage("Checking…");
    try {
      const res = await fetch(`/api/v1/sites/${siteId}/verify`, { method: "POST" });
      if (!res.ok) {
        setMessage(await readError(res, "The check could not run. Please try again."));
      } else {
        const data: { verified: boolean; error: string | null } = await res.json();
        setMessage(data.verified ? "Verified. You can now check up to 50 pages." : data.error);
        if (data.verified) router.refresh();
      }
    } catch {
      setMessage("The check could not run. Check your connection and try again.");
    }
    setPending(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={verify}
        aria-disabled={pending}
        className={`${buttonClass} self-start`}
      >
        Check verification
      </button>
      <p role="status" className="text-sm">
        {message}
      </p>
    </div>
  );
}

/** Starts an audit of the site's homepage with the given page budget. */
export function StartSiteAudit({ origin, pageLimit }: { origin: string; pageLimit: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function start() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/audits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: `${origin}/`, pageLimit }),
      });
      if (!res.ok) {
        setError(await readError(res, "The check could not be started. Please try again."));
        setPending(false);
        return;
      }
      const audit: { id: string } = await res.json();
      router.push(`/audits/${audit.id}`);
    } catch {
      setError("The check could not be started. Check your connection and try again.");
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={start}
        aria-disabled={pending}
        className={`${buttonClass} self-start`}
      >
        {pending ? "Starting…" : `Check up to ${pageLimit} pages`}
      </button>
      <p role="alert" className="text-sm font-medium text-red-800 dark:text-red-300">
        {error}
      </p>
    </div>
  );
}

/** Removes the site after a confirmation; its past audits stay available. */
export function DeleteSiteButton({ siteId, origin }: { siteId: string; origin: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function remove() {
    if (pending || !window.confirm(`Remove ${origin} from your sites?`)) return;
    setPending(true);
    const res = await fetch(`/api/v1/sites/${siteId}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) router.push("/sites");
    else setPending(false);
  }

  return (
    <button
      type="button"
      onClick={remove}
      aria-disabled={pending}
      className="min-h-11 self-start rounded-md border border-neutral-500 px-5 font-medium"
    >
      Remove site
    </button>
  );
}
