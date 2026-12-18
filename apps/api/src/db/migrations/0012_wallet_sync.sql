CREATE TABLE `wallet_deletions` (
	`record_id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `expenses` ADD `wallet_record_id` text;--> statement-breakpoint
ALTER TABLE `expenses` ADD `wallet_state` text;--> statement-breakpoint
ALTER TABLE `expenses` ADD `wallet_error` text;--> statement-breakpoint
CREATE INDEX `expenses_wallet_state_idx` ON `expenses` (`wallet_state`);