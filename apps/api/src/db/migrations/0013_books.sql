CREATE TABLE `book_bookmarks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`file_id` integer NOT NULL,
	`page` integer NOT NULL,
	`note` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `book_bookmarks_file_idx` ON `book_bookmarks` (`file_id`,`page`);--> statement-breakpoint
CREATE TABLE `book_progress` (
	`file_id` integer PRIMARY KEY NOT NULL,
	`page` integer NOT NULL,
	`pages` integer NOT NULL,
	`last_read_at` integer NOT NULL
);
