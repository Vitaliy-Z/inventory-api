ALTER TABLE `movements` ADD `changed_by_id` integer REFERENCES employees(id);--> statement-breakpoint
ALTER TABLE `movements` ADD `changed_at` integer;