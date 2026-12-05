"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

export function ScanForm() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const url = new FormData(event.currentTarget).get("url")?.toString().trim() ?? "";
    if (!url) {
      setError("Enter the address of the page to check, for example shop.example.com.");
      inputRef.current?.focus();
      return;
    }

    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/audits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "The scan could not be started. Please try again.");
        setPending(false);
        inputRef.current?.focus();
        return;
      }
      router.push(`/audits/${data.id}`);
    } catch {
      setError("The scan could not be started. Check your connection and try again.");
      setPending(false);
      inputRef.current?.focus();
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      <label htmlFor="url" className="text-base font-medium">
        Website address
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          ref={inputRef}
          id="url"
          name="url"
          type="text"
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          placeholder="shop.example.com"
          aria-describedby={error ? "url-hint url-error" : "url-hint"}
          aria-invalid={error ? true : undefined}
          className="min-h-11 flex-1 rounded-md border border-neutral-500 bg-white px-3 text-base text-neutral-900 placeholder:text-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-400"
        />
        <button
          type="submit"
          aria-disabled={pending}
          className="min-h-11 rounded-md bg-blue-700 px-5 font-medium text-white hover:bg-blue-800 aria-disabled:cursor-progress aria-disabled:opacity-80"
        >
          {pending ? "Starting…" : "Check page"}
        </button>
      </div>
      <p id="url-hint" className="text-sm text-neutral-700 dark:text-neutral-300">
        One public page per check, free and without an account.
      </p>
      <p id="url-error" role="alert" className="text-sm font-medium text-red-800 dark:text-red-300">
        {error}
      </p>
    </form>
  );
}
