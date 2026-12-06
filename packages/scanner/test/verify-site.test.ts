import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { metaTokens, verificationTxtValue, verifySite } from "../src/verify-site.ts";

describe("metaTokens", () => {
  it("reads the token whatever the attribute order and quoting", () => {
    expect(
      metaTokens(
        `<head><meta content="abc" name="wayfix-site-verification"><meta name=wayfix-site-verification content=def /><meta name="other" content="x"></head>`,
      ),
    ).toEqual(["abc", "def"]);
  });
});

describe("verifySite", () => {
  let server: Server;
  let origin: URL;
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === "/") {
        res.writeHead(200, { "content-type": "text/html" });
        res.end(
          '<html><head><meta name="wayfix-site-verification" content="tok-meta"></head></html>',
        );
      } else res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const base = { allowHosts: ["127.0.0.1"], userAgent: "WayfixBot/test" };

  it("accepts the meta tag on the homepage", async () => {
    const result = await verifySite(origin, "tok-meta", { ...base, resolveTxt: async () => [] });
    expect(result).toEqual({ verified: true, method: "meta" });
  });

  it("accepts a TXT record, also split into several strings", async () => {
    const value = verificationTxtValue("tok-dns");
    const result = await verifySite(origin, "tok-dns", {
      ...base,
      resolveTxt: async () => [["v=spf1 -all"], [value.slice(0, 10), value.slice(10)]],
    });
    expect(result).toEqual({ verified: true, method: "dns" });
  });

  it("refuses a wrong token with a readable reason", async () => {
    const result = await verifySite(origin, "other", { ...base, resolveTxt: async () => [] });
    expect(result.verified).toBe(false);
    if (!result.verified) expect(result.error).toMatch(/TXT record/);
  });
});
