ALTER TABLE "audits" ADD COLUMN "progress" jsonb;--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "color_scheme" text DEFAULT 'light' NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "color_scheme" text DEFAULT 'light' NOT NULL;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "depth" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "dom_hash" text;