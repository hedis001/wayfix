// Domain verification (plan section 12, "Preventing abuse of crawling"): before crawling more
// than 5 pages, the user proves control of the site with a DNS TXT record or a meta tag on the
// homepage. Both carry the site's random token.
import { resolveTxt } from "node:dns/promises";
import { guardedFetchText, siteKey } from "./crawl.ts";

export const VERIFICATION_NAME = "wayfix-site-verification";

/** The TXT record value, also the meta tag's content prefix-free token. */
export function verificationTxtValue(token: string): string {
  return `${VERIFICATION_NAME}=${token}`;
}

export function verificationMetaTag(token: string): string {
  return `<meta name="${VERIFICATION_NAME}" content="${token}">`;
}

export type VerificationResult =
  { verified: true; method: "dns" | "meta" } | { verified: false; error: string };

type Options = {
  allowHosts: readonly string[];
  userAgent: string;
  /** Injectable for tests. */
  resolveTxt?: (hostname: string) => Promise<string[][]>;
};

/** Every meta tag token on the page with our name, whatever the attribute order or quoting. */
export function metaTokens(html: string): string[] {
  const tokens: string[] = [];
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const name = /\bname\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1];
    if (name?.toLowerCase() !== VERIFICATION_NAME) continue;
    const content = /\bcontent\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1];
    if (content) tokens.push(content);
  }
  return tokens;
}

async function checkDns(hostname: string, token: string, options: Options): Promise<boolean> {
  const resolve = options.resolveTxt ?? resolveTxt;
  const expected = verificationTxtValue(token);
  // The record may sit on the host itself or, for www sites, on the bare domain.
  const names = new Set([hostname, hostname.replace(/^www\./, "")]);
  for (const name of names) {
    try {
      const records = await resolve(name);
      if (records.some((parts) => parts.join("").trim() === expected)) return true;
    } catch {
      // No record or no such name: try the next one.
    }
  }
  return false;
}

async function checkMeta(origin: URL, token: string, options: Options): Promise<boolean | string> {
  const res = await guardedFetchText(new URL("/", origin).href, {
    allowHosts: options.allowHosts,
    userAgent: options.userAgent,
    maxBytes: 2_000_000,
  });
  if (!res) return "The homepage could not be loaded.";
  if (siteKey(new URL(res.url).hostname) !== siteKey(origin.hostname)) {
    return "The homepage redirects to another site.";
  }
  if (res.status >= 400) return `The homepage answered with HTTP ${res.status}.`;
  return metaTokens(res.text).includes(token);
}

export async function verifySite(
  origin: URL,
  token: string,
  options: Options,
): Promise<VerificationResult> {
  if (await checkDns(origin.hostname, token, options)) return { verified: true, method: "dns" };
  const meta = await checkMeta(origin, token, options);
  if (meta === true) return { verified: true, method: "meta" };
  return {
    verified: false,
    error:
      typeof meta === "string"
        ? `No TXT record found, and ${meta.charAt(0).toLowerCase()}${meta.slice(1)}`
        : "Neither the TXT record nor the meta tag was found. DNS changes can take a while to appear; try again in a few minutes.",
  };
}
export { defaultUserAgent, siteKey } from "./crawl.ts";
