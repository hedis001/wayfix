CREATE TABLE "audits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mode" text DEFAULT 'url' NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"start_url" text NOT NULL,
	"page_limit" integer DEFAULT 1 NOT NULL,
	"wcag_version" text DEFAULT '2.2' NOT NULL,
	"viewports" text[] DEFAULT '{desktop}'::text[] NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"error" text,
	"stats" jsonb
);
--> statement-breakpoint
CREATE TABLE "findings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"issue_id" uuid NOT NULL,
	"page_id" uuid NOT NULL,
	"viewport" text NOT NULL,
	"selector" text NOT NULL,
	"html_snippet" text NOT NULL,
	"failure_summary" text,
	"bbox" jsonb,
	"crop_key" text,
	"raw" jsonb,
	"ai_confidence" real
);
--> statement-breakpoint
CREATE TABLE "issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"audit_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"rule_id" text NOT NULL,
	"source" text DEFAULT 'axe' NOT NULL,
	"result_type" text NOT NULL,
	"impact" text,
	"wcag_criteria" text[] NOT NULL,
	"en301549_clauses" text[] NOT NULL,
	"severity" integer NOT NULL,
	"fixability" text NOT NULL,
	"occurrences" integer NOT NULL,
	"pages_affected" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"help_url" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"audit_id" uuid NOT NULL,
	"url" text NOT NULL,
	"final_url" text,
	"template_key" text,
	"title" text,
	"status_code" integer,
	"viewport" text DEFAULT 'desktop' NOT NULL,
	"screenshot_key" text,
	"screenshot_width" integer,
	"screenshot_height" integer,
	"html_key" text,
	"scanned_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rule_explanations" (
	"rule_id" text NOT NULL,
	"locale" text NOT NULL,
	"prompt_version" text NOT NULL,
	"headline" text NOT NULL,
	"who_is_affected" text[] NOT NULL,
	"explanation" text NOT NULL,
	"how_to_fix" text NOT NULL,
	"model" text NOT NULL,
	"tokens_in" integer,
	"tokens_out" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rule_explanations_rule_id_locale_prompt_version_pk" PRIMARY KEY("rule_id","locale","prompt_version")
);
--> statement-breakpoint
ALTER TABLE "findings" ADD CONSTRAINT "findings_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "findings" ADD CONSTRAINT "findings_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_audit_id_audits_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."audits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_audit_id_audits_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."audits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "findings_issue_idx" ON "findings" USING btree ("issue_id");--> statement-breakpoint
CREATE INDEX "issues_audit_severity_idx" ON "issues" USING btree ("audit_id","severity" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "issues_fingerprint_idx" ON "issues" USING btree ("fingerprint");--> statement-breakpoint
CREATE INDEX "pages_audit_template_idx" ON "pages" USING btree ("audit_id","template_key");