// Keyboard checks on fixture pages with seeded keyboard bugs, in real Chromium.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanPage } from "../src/scan.ts";

const SHOP = `<!doctype html>
<html lang="en">
  <head>
    <title>Keyboard fixture</title>
    <style>
      body { margin: 0; font: 16px sans-serif; }
      .nav a { outline: none; color: #000; margin-right: 8px; }
      .good:focus { outline: 3px solid #1d4ed8; }
      .cookie { position: fixed; bottom: 0; left: 0; right: 0; height: 160px; background: #222; color: #fff; }
      .spacer { height: 1400px; }
      .pointer { cursor: pointer; padding: 8px; }
      @media (prefers-color-scheme: dark) {
        body { background: #111; color: #fff; }
        .dim { color: #333; }
      }
    </style>
  </head>
  <body>
    <header>
      <nav class="nav">
        <a href="/a">One</a><a href="/b">Two</a><a href="/c">Three</a>
        <a href="/d">Four</a><a href="/e">Five</a><a href="/f">Six</a>
      </nav>
    </header>
    <main>
      <h1>Products</h1>
      <p class="dim">Fine print</p>
      <a class="good" href="/ok">Visible focus</a>
      <div id="add" onclick="this.textContent = 'Added'" style="padding: 8px">Add to cart</div>
      <div class="pointer">Looks clickable</div>
      <div id="custom" tabindex="0" onclick="void 0" style="padding: 8px">Custom button</div>
      <div class="spacer"></div>
      <a class="good" id="hidden-link" href="/below">Below the fold</a>
    </main>
    <div class="cookie">We use cookies</div>
  </body>
</html>`;

const TRAP = `<!doctype html>
<html lang="en">
  <head><title>Trap</title></head>
  <body>
    <main>
      <h1>Search</h1>
      <a href="/before">Before</a>
      <input id="q" aria-label="Search" onkeydown="if (event.key === 'Tab') event.preventDefault()">
      <a href="/after">After</a>
    </main>
  </body>
</html>`;

let server: Server;
let base: string;
let browser: Browser;

beforeAll(async () => {
  server = createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(req.url === "/trap" ? TRAP : SHOP);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  browser = await chromium.launch();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  server?.closeAllConnections();
  await new Promise((resolve) => server?.close(resolve));
}, 30_000);

describe("keyboard checks", () => {
  it("finds the seeded keyboard bugs and nothing on well-behaved elements", async () => {
    const scan = await scanPage(browser, `${base}/`, {
      allowHosts: ["127.0.0.1"],
      keyboard: true,
      darkMode: true,
    });
    const kbd = scan.findings.filter((f) => f.source === "keyboard");
    const by = (rule: string) => kbd.filter((f) => f.ruleId === rule);

    // Nav links have outline: none and no other focus style; the styled links are fine.
    expect(by("kbd-focus-visible").length).toBeGreaterThanOrEqual(1);
    expect(
      by("kbd-focus-visible").every((f) => f.html.includes("/") && !f.html.includes("good")),
    ).toBe(true);

    // The cookie bar covers the link below the fold when it is scrolled into view.
    expect(by("kbd-focus-obscured").map((f) => f.selector)).toContain("#hidden-link");

    const clickOnly = by("kbd-click-only");
    expect(clickOnly.find((f) => f.selector === "#add")?.resultType).toBe("violation");
    expect(clickOnly.find((f) => f.html.includes("Looks clickable"))?.resultType).toBe(
      "needs_review",
    );
    expect(by("kbd-no-key-handler").map((f) => f.selector)).toContain("#custom");

    // Six nav links before the main content and no skip link.
    expect(by("kbd-skip-link")).toHaveLength(1);

    expect(by("kbd-trap")).toHaveLength(0);
    expect(scan.keyboard?.ended).toBe("wrapped");
    expect(kbd.every((f) => f.tags.some((t) => /^wcag\d{3,4}$/.test(t)))).toBe(true);

    // Dark mode: the page restyles itself, and the dim text fails contrast only there.
    expect(scan.darkMode).toBe("checked");
    expect(
      scan.findings.some(
        (f) => f.colorScheme === "dark" && f.ruleId === "color-contrast" && f.html.includes("dim"),
      ),
    ).toBe(true);
  }, 60_000);

  it("detects a keyboard trap", async () => {
    const scan = await scanPage(browser, `${base}/trap`, {
      allowHosts: ["127.0.0.1"],
      keyboard: true,
    });
    const traps = scan.findings.filter((f) => f.ruleId === "kbd-trap");
    expect(traps.map((f) => f.selector)).toEqual(["#q"]);
    expect(scan.keyboard?.ended).toBe("trap");
  }, 60_000);

  it("collects links and a structure hash for the crawler", async () => {
    const scan = await scanPage(browser, `${base}/`, { allowHosts: ["127.0.0.1"] });
    expect(scan.links).toContain(`${base}/below`);
    expect(scan.domHash).toMatch(/^[0-9a-f]{16}$/);
    expect(scan.keyboard).toBeNull();
    expect(scan.darkMode).toBe("skipped");
  }, 60_000);
});
