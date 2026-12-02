CREATE TABLE `positions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`symbol` text NOT NULL,
	`quantity` text NOT NULL,
	`avg_price` text NOT NULL,
	`currency` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `positions_symbol_idx` ON `positions` (`symbol`);--> statement-breakpoint
CREATE TABLE `price_alerts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`symbol` text NOT NULL,
	`kind` text NOT NULL,
	`threshold` text NOT NULL,
	`rearm` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`armed` integer DEFAULT true NOT NULL,
	`last_triggered_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `price_alerts_symbol_idx` ON `price_alerts` (`symbol`,`active`);--> statement-breakpoint
CREATE TABLE `quote_snapshots` (
	`symbol` text PRIMARY KEY NOT NULL,
	`price` real,
	`previous_close` real,
	`currency` text,
	`market_state` text NOT NULL,
	`provider` text NOT NULL,
	`delayed` integer NOT NULL,
	`as_of` integer,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `watchlist` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`symbol` text NOT NULL,
	`name` text NOT NULL,
	`exchange` text NOT NULL,
	`currency` text NOT NULL,
	`sort_order` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `watchlist_symbol_unique` ON `watchlist` (`symbol`);