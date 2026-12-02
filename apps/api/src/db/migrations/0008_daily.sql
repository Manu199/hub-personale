CREATE TABLE `backups` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`file_name` text,
	`size_bytes` integer,
	`error` text
);
--> statement-breakpoint
CREATE TABLE `card_reviews` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`card_id` integer NOT NULL,
	`rating` integer NOT NULL,
	`reviewed_at` integer NOT NULL,
	`local_date` text NOT NULL,
	`duration_ms` integer NOT NULL,
	`previous_state` integer NOT NULL,
	`previous` text NOT NULL,
	FOREIGN KEY (`card_id`) REFERENCES `cards`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `card_reviews_card_idx` ON `card_reviews` (`card_id`);--> statement-breakpoint
CREATE INDEX `card_reviews_date_idx` ON `card_reviews` (`local_date`);--> statement-breakpoint
CREATE TABLE `cards` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`uid` text NOT NULL,
	`entry_id` integer NOT NULL,
	`kind` text NOT NULL,
	`front` text NOT NULL,
	`back` text NOT NULL,
	`cloze_ordinal` integer,
	`group_id` text,
	`state` integer NOT NULL,
	`schedule_status` text NOT NULL,
	`due_at` integer NOT NULL,
	`last_review_at` integer,
	`stability` real NOT NULL,
	`stability_fast` real NOT NULL,
	`difficulty` real NOT NULL,
	`scheduled_days` real NOT NULL,
	`learning_step` integer NOT NULL,
	`reps` integer NOT NULL,
	`lapses` integer NOT NULL,
	`suspended` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`entry_id`) REFERENCES `entries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cards_uid_unique` ON `cards` (`uid`);--> statement-breakpoint
CREATE INDEX `cards_due_idx` ON `cards` (`suspended`,`due_at`);--> statement-breakpoint
CREATE INDEX `cards_entry_idx` ON `cards` (`entry_id`);--> statement-breakpoint
CREATE INDEX `cards_group_idx` ON `cards` (`group_id`);--> statement-breakpoint
CREATE TABLE `habit_logs` (
	`habit_id` integer NOT NULL,
	`date` text NOT NULL,
	`count` integer NOT NULL,
	PRIMARY KEY(`habit_id`, `date`),
	FOREIGN KEY (`habit_id`) REFERENCES `habits`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `habits` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`icon` text NOT NULL,
	`color` text NOT NULL,
	`frequency` text NOT NULL,
	`target` integer NOT NULL,
	`weekdays` integer NOT NULL,
	`sort_order` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived_at` integer
);
