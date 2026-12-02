CREATE TABLE `calendars` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`color` text NOT NULL,
	`sort_order` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `calendars_name_unique` ON `calendars` ("name" COLLATE NOCASE);--> statement-breakpoint
CREATE TABLE `event_overrides` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`event_id` integer NOT NULL,
	`recurrence_id` text NOT NULL,
	`title` text,
	`description` text,
	`location` text,
	`all_day` integer NOT NULL,
	`start_at` integer,
	`end_at` integer,
	`start_date` text,
	`end_date` text,
	`reminders` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `event_overrides_unique` ON `event_overrides` (`event_id`,`recurrence_id`);--> statement-breakpoint
CREATE TABLE `events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`uid` text NOT NULL,
	`calendar_id` integer NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`all_day` integer NOT NULL,
	`start_at` integer,
	`end_at` integer,
	`start_date` text,
	`end_date` text,
	`time_zone` text NOT NULL,
	`rrule` text,
	`exdates` text DEFAULT '[]' NOT NULL,
	`reminders` text DEFAULT '[]' NOT NULL,
	`sequence` integer DEFAULT 0 NOT NULL,
	`span_start` integer NOT NULL,
	`span_end` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`calendar_id`) REFERENCES `calendars`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "events_timing" CHECK(("events"."all_day" = 1 AND "events"."start_date" IS NOT NULL AND "events"."end_date" IS NOT NULL AND "events"."start_at" IS NULL AND "events"."end_at" IS NULL) OR ("events"."all_day" = 0 AND "events"."start_at" IS NOT NULL AND "events"."end_at" IS NOT NULL AND "events"."start_date" IS NULL AND "events"."end_date" IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `events_uid_unique` ON `events` (`uid`);--> statement-breakpoint
CREATE INDEX `events_span_idx` ON `events` (`deleted_at`,`span_start`,`span_end`);--> statement-breakpoint
CREATE INDEX `events_calendar_idx` ON `events` (`calendar_id`);--> statement-breakpoint
CREATE TABLE `ics_feeds` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`token_hash` text NOT NULL,
	`include_tasks` integer NOT NULL,
	`hide_details` integer NOT NULL,
	`calendar_ids` text,
	`created_at` integer NOT NULL,
	`last_access_at` integer,
	`revoked_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ics_feeds_token_hash_unique` ON `ics_feeds` (`token_hash`);--> statement-breakpoint
CREATE TABLE `reminder_queue` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_type` text NOT NULL,
	`source_uid` text NOT NULL,
	`occurrence_key` text NOT NULL,
	`minutes_before` integer NOT NULL,
	`fire_at` integer NOT NULL,
	`sent_at` integer,
	`outcome` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reminder_queue_unique` ON `reminder_queue` (`source_type`,`source_uid`,`occurrence_key`,`minutes_before`,`fire_at`);--> statement-breakpoint
CREATE INDEX `reminder_queue_due_idx` ON `reminder_queue` (`sent_at`,`fire_at`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`uid` text NOT NULL,
	`parent_id` integer,
	`title` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`due_date` text,
	`due_at` integer,
	`priority` integer DEFAULT 0 NOT NULL,
	`project` text,
	`completed_at` integer,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`reminders` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`parent_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "tasks_single_due" CHECK("tasks"."due_date" IS NULL OR "tasks"."due_at" IS NULL),
	CONSTRAINT "tasks_priority" CHECK("tasks"."priority" BETWEEN 0 AND 3)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tasks_uid_unique` ON `tasks` (`uid`);--> statement-breakpoint
CREATE INDEX `tasks_parent_idx` ON `tasks` (`parent_id`);--> statement-breakpoint
CREATE INDEX `tasks_due_date_idx` ON `tasks` (`deleted_at`,`due_date`);--> statement-breakpoint
CREATE INDEX `tasks_due_at_idx` ON `tasks` (`deleted_at`,`due_at`);--> statement-breakpoint
CREATE TABLE `known_devices` (
	`id_hash` text PRIMARY KEY NOT NULL,
	`user_agent` text NOT NULL,
	`first_seen_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`user_agent` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_ok_at` integer,
	`fail_count` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);