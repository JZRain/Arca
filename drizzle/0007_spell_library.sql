CREATE TABLE "library_spells" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"name" text NOT NULL,
	"school" text DEFAULT '' NOT NULL,
	"rank" integer DEFAULT 1 NOT NULL,
	"requirement" text DEFAULT '' NOT NULL,
	"casting_time" text DEFAULT '' NOT NULL,
	"range" text DEFAULT '' NOT NULL,
	"duration" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "magic_schools" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "library_spells" ADD CONSTRAINT "library_spells_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magic_schools" ADD CONSTRAINT "magic_schools_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "library_spells_campaign_idx" ON "library_spells" USING btree ("campaign_id");--> statement-breakpoint
CREATE UNIQUE INDEX "magic_schools_name_key" ON "magic_schools" USING btree ("campaign_id","name");