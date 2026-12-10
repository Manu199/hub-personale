CREATE TABLE `school_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`source_id` text,
	`title` text NOT NULL,
	`subject` text,
	`kind` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`all_day` integer NOT NULL,
	`start_at` integer,
	`end_at` integer,
	`start_date` text,
	`end_date` text,
	`span_start` integer NOT NULL,
	`span_end` integer NOT NULL,
	`source_color` text,
	`content_hash` text NOT NULL,
	`raw` text NOT NULL,
	`first_seen_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`removed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "school_events_timing" CHECK(("school_events"."all_day" = 1 AND "school_events"."start_date" IS NOT NULL AND "school_events"."end_date" IS NOT NULL AND "school_events"."start_at" IS NULL AND "school_events"."end_at" IS NULL) OR ("school_events"."all_day" = 0 AND "school_events"."start_at" IS NOT NULL AND "school_events"."end_at" IS NOT NULL AND "school_events"."start_date" IS NULL AND "school_events"."end_date" IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `school_events_key_unique` ON `school_events` (`key`);--> statement-breakpoint
CREATE INDEX `school_events_span_idx` ON `school_events` (`removed_at`,`span_start`,`span_end`);