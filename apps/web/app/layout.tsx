import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Wayfix", template: "%s · Wayfix" },
  description: "Find accessibility problems on your website and get verified fixes.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col bg-white text-neutral-900 antialiased dark:bg-neutral-950 dark:text-neutral-100">
        <a
          href="#main"
          className="sr-only rounded bg-blue-700 px-4 py-2 text-white focus:not-sr-only focus:absolute focus:left-4 focus:top-4"
        >
          Skip to content
        </a>
        <header className="border-b print:hidden border-neutral-200 dark:border-neutral-800">
          <div className="mx-auto flex max-w-4xl items-center px-6 py-4">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              Wayfix
            </Link>
          </div>
        </header>
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-4xl flex-1 px-6 py-10 print:max-w-none print:p-0"
        >
          {children}
        </main>
        <footer className="border-t print:hidden border-neutral-200 dark:border-neutral-800">
          <p className="mx-auto max-w-4xl px-6 py-6 text-sm text-neutral-700 dark:text-neutral-300">
            Wayfix reports and fixes what it can detect and lists what needs a human. No automated
            tool can certify legal compliance.
          </p>
        </footer>
      </body>
    </html>
  );
}
