CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`color` text NOT NULL,
	`icon` text NOT NULL,
	`sort_order` integer NOT NULL,
	`template` text DEFAULT '' NOT NULL,
	`srs_enabled` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_name_unique` ON `categories` ("name" COLLATE NOCASE);--> statement-breakpoint
CREATE TABLE `entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`uid` text NOT NULL,
	`title` text,
	`body` text,
	`title_key` text,
	`occurred_at` integer NOT NULL,
	`local_date` text NOT NULL,
	`category_id` integer NOT NULL,
	`is_important` integer DEFAULT false NOT NULL,
	`is_pinned` integer DEFAULT false NOT NULL,
	`needs_review` integer DEFAULT false NOT NULL,
	`is_private` integer DEFAULT false NOT NULL,
	`enc_payload` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "entries_private_payload" CHECK(("entries"."is_private" = 0 AND "entries"."enc_payload" IS NULL) OR ("entries"."is_private" = 1 AND "entries"."enc_payload" IS NOT NULL AND "entries"."title" IS NULL AND "entries"."body" IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `entries_uid_unique` ON `entries` (`uid`);--> statement-breakpoint
CREATE INDEX `entries_timeline_idx` ON `entries` (`deleted_at`,`occurred_at`,`id`);--> statement-breakpoint
CREATE INDEX `entries_category_idx` ON `entries` (`category_id`);--> statement-breakpoint
CREATE INDEX `entries_local_date_idx` ON `entries` (`local_date`);--> statement-breakpoint
CREATE INDEX `entries_title_key_idx` ON `entries` (`title_key`);--> statement-breakpoint
CREATE TABLE `entry_links` (
	`entry_id` integer NOT NULL,
	`target_key` text NOT NULL,
	`target_title` text NOT NULL,
	PRIMARY KEY(`entry_id`, `target_key`),
	FOREIGN KEY (`entry_id`) REFERENCES `entries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `entry_links_target_idx` ON `entry_links` (`target_key`);--> statement-breakpoint
CREATE TABLE `entry_tags` (
	`entry_id` integer NOT NULL,
	`tag_id` integer NOT NULL,
	`source` text NOT NULL,
	PRIMARY KEY(`entry_id`, `tag_id`, `source`),
	FOREIGN KEY (`entry_id`) REFERENCES `entries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `entry_tags_tag_idx` ON `entry_tags` (`tag_id`);--> statement-breakpoint
CREATE TABLE `saved_filters` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`filter` text NOT NULL,
	`sort_order` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tags` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`path` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tags_path_unique` ON `tags` (`path`);--> statement-breakpoint
CREATE TABLE `vault` (
	`id` integer PRIMARY KEY NOT NULL,
	`kdf_salt` text NOT NULL,
	`kdf_params` text NOT NULL,
	`dek_by_passphrase` text NOT NULL,
	`dek_by_recovery_key` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "vault_single_row" CHECK("vault"."id" = 1)
);
