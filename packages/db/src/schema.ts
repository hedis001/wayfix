// Database schema (plan section 10). M1 has the tables a single-page scan needs; users, sites,
// fixes, pull requests and reports arrive with the milestones that use them.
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
};

export type BoundingBox = { x: number; y: number; width: number; height: number };

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const audits = pgTable("audits", {
  id: uuid("id").primaryKey().defaultRandom(),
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
export type Page = typeof pages.$inferSelect;
export type Issue = typeof issues.$inferSelect;
export type Finding = typeof findings.$inferSelect;
export type RuleExplanation = typeof ruleExplanations.$inferSelect;
