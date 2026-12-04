export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 px-6">
      <h1 className="text-4xl font-semibold tracking-tight">Wayfix</h1>
      <p className="text-lg text-neutral-700 dark:text-neutral-300">
        Find accessibility problems on your website, understand them in plain language, and get
        verified fixes.
      </p>
      <p className="text-sm text-neutral-600 dark:text-neutral-400">
        Scanning is not available yet. Wayfix reports what it can detect and lists what needs a
        human; no automated tool can certify legal compliance.
      </p>
    </main>
  );
}
