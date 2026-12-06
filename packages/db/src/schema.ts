// Database schema (plan section 10). M1 and M2 have the tables URL audits need, plus users,
// sessions and sites; fixes, pull requests and reports arrive with the milestones that use them.
// Raw scanner output goes into JSONB so the schema stays stable while rules evolve; large
// artefacts (screenshots, HTML snapshots) live in object storage and are referenced by key.
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const AUDIT_STATUSES = [
  "queued",
  "crawling",
  "scanning",
  "analysing",
  "done",
  "failed",
] as const;
export type AuditStatus = (typeof AUDIT_STATUSES)[number];

export type AuditStats = {
  pages: number;
  violations: number;
  needsReview: number;
  issuesByImpact: { critical: number; serious: number; moderate: number; minor: number };
  durationMs: number;
  /** Scan engine and settings, for the report's methodology section (absent on older audits). */
  axeVersion?: string;
  viewport?: string;
  /** Viewports each page was scanned in (M2; older audits have `viewport` only). */
  viewports?: string[];
  /** Crawl summary (M2). */
  crawl?: {
    pagesFailed: number;
    skippedByRobots: number;
    skippedAsTemplate: number;
    usedSitemap: boolean;
  };
  /** Pages whose dark colour scheme was checked for contrast. */
  darkModePages?: number;
  /** Pages where the keyboard walk could not finish (trap, modal or time limit). */
  keyboardIncomplete?: number;
};

/** Live progress while an audit runs, read by the progress stream. */
export type AuditProgress = {
  stage: AuditStatus;
  pagesFound: number;
  pagesDone: number;
  currentUrl?: string;
  updatedAt: string;
};

export type BoundingBox = { x: number; y: number; width: number; height: number };

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  githubId: text("github_id").notNull().unique(),
  login: text("login").notNull(),
  name: text("name"),
  /** Primary verified email from GitHub, when the user shares one. */
  email: text("email"),
  avatarUrl: text("avatar_url"),
  locale: text("locale").notNull().default("en"),
  createdAt: createdAt(),
  lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
});

/** Server-side sessions: the cookie holds a random token, the table only its SHA-256 hash. */
export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const SITE_VERIFICATION_METHODS = ["dns", "meta"] as const;

/**
 * A site a user wants to audit. Crawls of more than 5 pages need it verified (plan section 12):
 * a DNS TXT record or a meta tag on the homepage carrying the site's token.
 */
export const sites = pgTable(
  "sites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Normalised origin, e.g. "https://shop.example.com". */
    origin: text("origin").notNull(),
    /** Hostname without "www.", used to match audits to the site. */
    hostKey: text("host_key").notNull(),
    verificationToken: text("verification_token").notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verificationMethod: text("verification_method", { enum: SITE_VERIFICATION_METHODS }),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    lastCheckError: text("last_check_error"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("sites_owner_origin_idx").on(t.ownerId, t.origin)],
);

export const audits = pgTable("audits", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Null for anonymous audits. */
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
  mode: text("mode", { enum: ["url", "repo"] })
    .notNull()
    .default("url"),
  status: text("status", { enum: AUDIT_STATUSES }).notNull().default("queued"),
  startUrl: text("start_url").notNull(),
  pageLimit: integer("page_limit").notNull().default(1),
  wcagVersion: text("wcag_version").notNull().default("2.2"),
  viewports: text("viewports")
    .array()
    .notNull()
    .default(sql`'{desktop}'::text[]`),
  locale: text("locale").notNull().default("en"),
  createdAt: createdAt(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  error: text("error"),
  stats: jsonb("stats").$type<AuditStats>(),
  progress: jsonb("progress").$type<AuditProgress>(),
});

export const pages = pgTable(
  "pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    auditId: uuid("audit_id")
      .notNull()
      .references(() => audits.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    finalUrl: text("final_url"),
    templateKey: text("template_key"),
    /** Link depth from the start page: 0 for the start page. */
    depth: integer("depth").notNull().default(0),
    domHash: text("dom_hash"),
    title: text("title"),
    statusCode: integer("status_code"),
    viewport: text("viewport").notNull().default("desktop"),
    screenshotKey: text("screenshot_key"),
    screenshotWidth: integer("screenshot_width"),
    screenshotHeight: integer("screenshot_height"),
    htmlKey: text("html_key"),
    scannedAt: timestamp("scanned_at", { withTimezone: true }),
  },
  (t) => [index("pages_audit_template_idx").on(t.auditId, t.templateKey)],
);

export const issues = pgTable(
  "issues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    auditId: uuid("audit_id")
      .notNull()
      .references(() => audits.id, { onDelete: "cascade" }),
    fingerprint: text("fingerprint").notNull(),
    ruleId: text("rule_id").notNull(),
    source: text("source", { enum: ["axe", "keyboard", "ai"] })
      .notNull()
      .default("axe"),
    /** "needs_review" is axe's "incomplete": a human (or later an AI check) must decide. */
    resultType: text("result_type", { enum: ["violation", "needs_review"] }).notNull(),
    /** Issues found only with the dark colour scheme are kept apart from light ones. */
    colorScheme: text("color_scheme", { enum: ["light", "dark"] })
      .notNull()
      .default("light"),
    impact: text("impact", { enum: ["critical", "serious", "moderate", "minor"] }),
    wcagCriteria: text("wcag_criteria").array().notNull(),
    en301549Clauses: text("en301549_clauses").array().notNull(),
    severity: integer("severity").notNull(),
    fixability: text("fixability", { enum: ["auto", "assisted", "manual"] }).notNull(),
    occurrences: integer("occurrences").notNull(),
    pagesAffected: integer("pages_affected").notNull(),
    /** axe's one-line rule summary; the plain-language headline comes from rule_explanations. */
    title: text("title").notNull(),
    description: text("description").notNull(),
    helpUrl: text("help_url"),
    status: text("status", { enum: ["open", "fixed", "ignored"] })
      .notNull()
      .default("open"),
    createdAt: createdAt(),
  },
  (t) => [
    index("issues_audit_severity_idx").on(t.auditId, t.severity.desc()),
    index("issues_fingerprint_idx").on(t.fingerprint),
  ],
);

export const findings = pgTable(
  "findings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    viewport: text("viewport").notNull(),
    colorScheme: text("color_scheme", { enum: ["light", "dark"] })
      .notNull()
      .default("light"),
    selector: text("selector").notNull(),
    htmlSnippet: text("html_snippet").notNull(),
    failureSummary: text("failure_summary"),
    bbox: jsonb("bbox").$type<BoundingBox>(),
    cropKey: text("crop_key"),
    raw: jsonb("raw"),
    aiConfidence: real("ai_confidence"),
  },
  (t) => [index("findings_issue_idx").on(t.issueId)],
);

/**
 * Plain-language explanations, generated once per rule and locale and reused by every audit
 * (plan M1). The prompt version is part of the cache identity so a better prompt regenerates.
 */
export const ruleExplanations = pgTable(
  "rule_explanations",
  {
    ruleId: text("rule_id").notNull(),
    locale: text("locale").notNull(),
    promptVersion: text("prompt_version").notNull(),
    headline: text("headline").notNull(),
    whoIsAffected: text("who_is_affected").array().notNull(),
    explanation: text("explanation").notNull(),
    howToFix: text("how_to_fix").notNull(),
    model: text("model").notNull(),
    tokensIn: integer("tokens_in"),
    tokensOut: integer("tokens_out"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.ruleId, t.locale, t.promptVersion] })],
);

export type Audit = typeof audits.$inferSelect;
export type User = typeof users.$inferSelect;
export type Site = typeof sites.$inferSelect;
export type Page = typeof pages.$inferSelect;
export type Issue = typeof issues.$inferSelect;
export type Finding = typeof findings.$inferSelect;
export type RuleExplanation = typeof ruleExplanations.$inferSelect;
