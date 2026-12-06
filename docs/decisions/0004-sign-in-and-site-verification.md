# 0004: Sign-in, sites and domain verification

Status: accepted (M2)

## Context

The last M2 item: people sign in with GitHub, add their sites and prove they own them. Only a
verified site may be crawled beyond the anonymous page limit (plan: 5 pages anonymous, 50 for a
verified site), so the crawler cannot be pointed at someone else's site at full depth.

## Decision

**Our own GitHub OAuth flow, not an auth library.** It is about 200 lines (`apps/web/lib/auth.ts`
and `app/api/auth/*`): the web flow with `state` and PKCE (S256), held in a short-lived httpOnly
cookie scoped to `/api/auth`. Wayfix requests no scopes, reads only `GET /user` and drops the
GitHub token right away. Repository access comes later (M4) through the GitHub App, not through
sign-in. A library would bring an adapter, its own tables and a session model we would still
have to fit to Drizzle, for one provider.

**Server-side sessions.** A random 32-byte token goes in the cookie; the database stores only
its SHA-256 (`sessions.token_hash`), so a leaked table cannot be replayed. The cookie is
`__Host-wayfix_session` under https (`wayfix_session` on plain-http localhost), httpOnly,
SameSite=Lax, 30 days. Signing out deletes the row.

**CSRF.** Mutating routes (sign-in as the dev user, sign-out, sites, verification) refuse a
request whose `Origin` is not the app's own. Starting an audit stays open to anyone, as the
public API, but a cross-site request is treated as anonymous: the session is ignored, so it
cannot use the user's quota or verified page limit. SameSite=Lax already keeps the cookie off
cross-site POSTs; the check covers older browsers and same-site subdomains. `returnTo` accepts
only relative paths (no `//`, no backslash), so sign-in cannot become an open redirect.

**Sites.** A site is an origin owned by one user (unique per owner and origin). Two people can
each add and verify the same domain; each gets their own token. Pages and API routes look sites
up by id and owner together, so another user's site is a 404, never a 403 that confirms it exists.

**Verification.** Either method proves control of the domain:

- DNS TXT `wayfix-site-verification=<token>` on the host, or on the bare domain (`www.` dropped),
- `<meta name="wayfix-site-verification" content="<token>">` on the homepage, fetched through
  the same SSRF guard as the crawler (`guardedFetchText`, every redirect hop checked).

Once verified, a site stays verified: a later failed check is recorded as `last_check_error`
but does not revoke access, so a DNS hiccup cannot break a running customer. Re-verification on
a schedule can come with billing. Checks are limited to 30 per user per day.

**Limits.** An audit request asks for 1 to 50 pages. More than `SCAN_MAX_PAGES_ANONYMOUS` needs
a signed-in owner of a verified site for that origin; otherwise the API answers 403
`verification_required`. The M1 shortcut that let allowlisted hosts skip the page limit is gone:
the allowlist only exempts hosts from the private-address check. Signed-in users are rate
limited per account (`user:<id>`), anonymous ones per IP. Audits record `user_id` and `site_id`.

**Development login.** `AUTH_DEV_LOGIN=1` under `next dev` adds a one-click "local developer"
account, so the flows can be tested without a GitHub app. It checks `NODE_ENV=development`, so a
production build ignores the variable.

## Consequences

- Real GitHub sign-in needs an OAuth App per environment (callback
  `<APP_URL>/api/auth/github/callback`); it was tested locally with the dev login and mocked
  failure paths, not yet end to end against GitHub.
- Email from GitHub is stored only if public on the profile; Wayfix has no email login yet.
- Expired sessions are ignored on read; deleting old rows is left to a periodic cleanup job.
