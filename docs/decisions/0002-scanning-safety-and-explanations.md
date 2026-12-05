# 0002: Scanning safety and cached explanations

Status: accepted (M1)

## SSRF guard

Anyone can submit a URL, so the scanner is an open door into our network unless every request
it makes is checked.

- The API checks the start URL (syntax, http/https only, no credentials, ports 80/443, and every
  resolved address must be public) before queueing; the worker checks it again.
- In the browser, every request goes through a Playwright route. The route resolves the host
  (cached per scan), refuses private addresses, then fetches the request itself with redirects
  turned off and hands the response to the page. A redirect therefore comes back as a new
  request and is checked again; Playwright does not show redirect hops to route handlers
  otherwise. WebSockets are checked the same way.
- "Public" means ipaddr.js classifies the address as `unicast`. Everything else is refused,
  including IPv4-mapped IPv6 forms of private addresses.
- Known gap: DNS rebinding between our lookup and Chromium's own. The route fetch uses
  Playwright's request stack, so the address checked is close to the one used, but not pinned.
  Production must also run the worker on a network with no route to internal services or cloud
  metadata (egress firewall). The code check is a second layer, not the only one.
- `SCAN_HOST_ALLOWLIST` exempts named hosts so the local stack can scan the Broken Shop. It is a
  development setting only.

## Explanations cached per rule

Plain-language explanations are written per axe rule, locale and prompt version, not per
finding, and stored in `rule_explanations`. A rule's explanation is generated once and reused by
every audit, which keeps the cost per scan near zero and the wording consistent. Changing the
prompt bumps `EXPLAIN_PROMPT_VERSION`, which regenerates them. The small model is used
(`WAYFIX_MODEL_SMALL`, default `claude-haiku-5-5`) with structured output. Without an API key,
or with `WAYFIX_AI=off`, the report falls back to axe-core's own text, so scanning never depends
on the AI service.
