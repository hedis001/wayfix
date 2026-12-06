// Scans a local fixture page with known accessibility bugs in real Chromium.
// Needs the Playwright browser: `pnpm --filter @wayfix/scanner exec playwright install chromium`.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanPage } from "../src/scan.ts";
import { UnsafeUrlError } from "../src/url-safety.ts";

const FIXTURE = `<!doctype html>
<html lang="en">
  <head><title>Fixture shop</title></head>
  <body>
    <header><nav><a href="/">Home</a> <button class="icon-btn"><svg width="16" height="16"></svg></button></nav></header>
    <main>
      <h1>Products</h1>
      <img src="/product.png" width="120" height="80">
      <form><input type="text" name="q"></form>
      <p style="color:#bbb;background:#fff">Low contrast text</p>
      <img src="http://169.254.169.254/latest/meta-data" alt="metadata probe">
    </main>
  </body>
</html>`;

let server: Server;
let base: string;
let browser: Browser;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === "/redirect") {
      res.writeHead(302, { location: "/" }).end();
    } else if (req.url === "/product.png") {
      res.writeHead(404).end();
    } else {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(FIXTURE);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  browser = await chromium.launch();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  // Chromium keeps connections alive; close them or server.close() waits for their timeout.
  server?.closeAllConnections();
  await new Promise((resolve) => server?.close(resolve));
}, 30_000);

describe("scanPage", () => {
  it("finds the seeded issues with element details, positions and crops", async () => {
    const scan = await scanPage(browser, `${base}/`, { allowHosts: ["127.0.0.1"] });

    const rules = new Set(scan.findings.map((f) => f.ruleId));
    for (const rule of ["image-alt", "button-name", "label", "color-contrast"]) {
      expect(rules).toContain(rule);
    }
    expect(scan.title).toBe("Fixture shop");
    expect(scan.statusCode).toBe(200);
    expect(scan.screenshot.data.byteLength).toBeGreaterThan(1_000);

    const button = scan.findings.find((f) => f.ruleId === "button-name");
    expect(button?.element).toMatchObject({
      tag: "button",
      classes: ["icon-btn"],
      landmarks: ["header", "nav"],
    });
    expect(button?.bbox?.width).toBeGreaterThan(0);
    expect(button?.crop?.byteLength).toBeGreaterThan(0);

    const label = scan.findings.find((f) => f.ruleId === "label");
    expect(label?.element?.inForm).toBe(true);
  }, 60_000);

  it("blocks requests to private addresses made by the page", async () => {
    const scan = await scanPage(browser, `${base}/`, { allowHosts: ["127.0.0.1"] });
    expect(scan.blockedRequests).toContain("http://169.254.169.254/latest/meta-data");
  }, 60_000);

  it("follows redirects through the guard", async () => {
    const scan = await scanPage(browser, `${base}/redirect`, { allowHosts: ["127.0.0.1"] });
    expect(scan.finalUrl).toBe(`${base}/`);
    expect(scan.findings.length).toBeGreaterThan(0);
  }, 60_000);

  it("refuses private start URLs unless allowlisted", async () => {
    await expect(scanPage(browser, `${base}/`)).rejects.toBeInstanceOf(UnsafeUrlError);
  });
});
