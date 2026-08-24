ALTER TABLE `transactions` ADD COLUMN `recurring_frequency` text;
--> statement-breakpoint
ALTER TABLE `transactions` ADD COLUMN `recurring_next_due` text;
--> statement-breakpoint
CREATE TABLE `app_notifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`recurring_transaction_id` integer NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`due_date` text NOT NULL,
	`is_read` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`recurring_transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE cascade
);
