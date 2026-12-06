import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  crawlSite,
  CrawlBlockedError,
  normalizePageUrl,
  parseRobots,
  parseSitemap,
  pathPattern,
  TemplateIndex,
  type VisitResult,
} from "../src/crawl.ts";

describe("normalizePageUrl", () => {
  it("drops fragments, tracking parameters and file links", () => {
    expect(normalizePageUrl("/a?utm_source=x&b=2&a=1#top", "https://shop.test/")?.href).toBe(
      "https://shop.test/a?a=1&b=2",
    );
    expect(normalizePageUrl("/brochure.pdf", "https://shop.test/")).toBeNull();
    expect(normalizePageUrl("mailto:hi@shop.test")).toBeNull();
    expect(normalizePageUrl("javascript:void(0)")).toBeNull();
  });
});

describe("templates", () => {
  it("turns ids, uuids, dates and numbered slugs into one pattern", () => {
    const p = (path: string) => pathPattern(new URL(path, "https://shop.test"));
    expect(p("/products/1")).toBe(p("/products/2"));
    expect(p("/orders/3f2a1c9e-1111-4a4a-9b9b-123456789abc")).toBe("/orders/:id");
    expect(p("/blog/2026/12/05/launch")).toBe("/blog/:id/:id/:id/launch");
    expect(p("/p/blue-shirt-1234")).toBe("/p/:id");
    expect(p("/about")).not.toBe(p("/contact"));
  });

  it("learns that slug siblings with the same structure are one template", () => {
    const index = new TemplateIndex(1);
    const shirt = new URL("https://shop.test/products/blue-shirt");
    const hat = new URL("https://shop.test/products/red-hat");
    const socks = new URL("https://shop.test/products/green-socks");
    index.reserve(shirt);
    index.recordStructure(shirt, "dom-a");
    index.reserve(hat);
    expect(index.recordStructure(hat, "dom-a")).toBe("/products/*");
    expect(index.hasRoom(socks)).toBe(false);
    // Different structure under another parent is still its own page type.
    expect(index.hasRoom(new URL("https://shop.test/help/returns"))).toBe(true);
  });
});

describe("robots.txt and sitemaps", () => {
  it("follows RFC 9309 for missing and failing robots.txt", () => {
    const page = new URL("https://shop.test/private/x");
    expect(parseRobots("https://shop.test/robots.txt", 404, "").isAllowed(page)).toBe(true);
    expect(parseRobots("https://shop.test/robots.txt", 503, "").isAllowed(page)).toBe(false);
    const rules = parseRobots(
      "https://shop.test/robots.txt",
      200,
      "User-agent: *\nDisallow: /private\nCrawl-delay: 2\nSitemap: https://shop.test/s.xml\n",
    );
    expect(rules.isAllowed(page)).toBe(false);
    expect(rules.isAllowed(new URL("https://shop.test/public"))).toBe(true);
    expect(rules.sitemaps).toEqual(["https://shop.test/s.xml"]);
    expect(rules.crawlDelayMs).toBe(2000);
  });

  it("reads urlsets and sitemap indexes", () => {
    expect(
      parseSitemap(
        "<urlset><url><loc> https://shop.test/a?x=1&amp;y=2 </loc></url><url><loc><![CDATA[https://shop.test/b]]></loc></url></urlset>",
      ),
    ).toEqual({ kind: "urlset", locs: ["https://shop.test/a?x=1&y=2", "https://shop.test/b"] });
    expect(
      parseSitemap(
        "<sitemapindex><sitemap><loc>https://shop.test/s1.xml</loc></sitemap></sitemapindex>",
      ).kind,
    ).toBe("index");
  });
});

describe("crawlSite", () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === "/robots.txt") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end(
          `User-agent: *\nDisallow: /admin\nSitemap: http://${req.headers.host}/sitemap.xml\n`,
        );
      } else if (req.url === "/sitemap.xml") {
        res.writeHead(200, { "content-type": "application/xml" });
        res.end(
          `<urlset><url><loc>http://${req.headers.host}/about</loc></url><url><loc>https://elsewhere.test/x</loc></url></urlset>`,
        );
      } else {
        res.writeHead(404).end();
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  // A fake site: every page links to the same set, product pages share one structure.
  const links: Record<string, string[]> = {
    "/": ["/products/1", "/products/2", "/products/3", "/admin", "/cart", "https://other.test/"],
    "/cart": ["/checkout", "/"],
    "/checkout": ["/checkout/done"],
    "/checkout/done": ["/checkout/done/deeper"],
  };
  const visitor =
    (visited: string[]) =>
    async (url: URL): Promise<VisitResult> => {
      visited.push(url.pathname);
      return {
        finalUrl: url.href,
        links: (links[url.pathname] ?? []).map((l) => new URL(l, url).href),
        domHash: url.pathname.startsWith("/products/") ? "product" : url.pathname,
      };
    };

  it("visits the start page, sitemap and links once per template, within depth and robots", async () => {
    const visited: string[] = [];
    const summary = await crawlSite(new URL(`${base}/`), {
      pageLimit: 50,
      allowHosts: ["127.0.0.1"],
      userAgent: "WayfixBot/test",
      minIntervalMs: 0,
      visit: visitor(visited),
    });
    expect(visited[0]).toBe("/");
    expect(visited).toContain("/about"); // from the sitemap
    expect(visited).toContain("/cart");
    expect(visited).not.toContain("/admin"); // robots.txt
    expect(visited.filter((p) => p.startsWith("/products/"))).toHaveLength(1);
    expect(visited).toContain("/checkout/done"); // depth 3
    expect(visited).not.toContain("/checkout/done/deeper"); // depth 4
    expect(summary.skippedByRobots).toBe(1);
    expect(summary.skippedAsTemplate).toBe(2);
    expect(summary.usedSitemap).toBe(true);
  });

  it("respects the page limit and the politeness interval", async () => {
    const visited: string[] = [];
    const started = Date.now();
    await crawlSite(new URL(`${base}/`), {
      pageLimit: 3,
      allowHosts: ["127.0.0.1"],
      userAgent: "WayfixBot/test",
      minIntervalMs: 150,
      visit: visitor(visited),
    });
    expect(visited).toHaveLength(3);
    expect(Date.now() - started).toBeGreaterThanOrEqual(300);
  });

  it("refuses a start page that robots.txt disallows", async () => {
    await expect(
      crawlSite(new URL(`${base}/admin`), {
        pageLimit: 5,
        allowHosts: ["127.0.0.1"],
        userAgent: "WayfixBot/test",
        visit: visitor([]),
      }),
    ).rejects.toBeInstanceOf(CrawlBlockedError);
  });
});
