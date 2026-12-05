CREATE TABLE `localAdminAccounts` (
	`userId` int NOT NULL,
	`username` varchar(64) NOT NULL,
	`passwordHash` varchar(256) NOT NULL,
	`isSuperAdmin` boolean NOT NULL DEFAULT false,
	`permissions` json NOT NULL,
	`mustChangePassword` boolean NOT NULL DEFAULT true,
	`sessionVersion` int unsigned NOT NULL DEFAULT 0,
	`disabledAt` timestamp,
	`failedAttempts` int unsigned NOT NULL DEFAULT 0,
	`lockedUntil` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `localAdminAccounts_userId` PRIMARY KEY(`userId`),
	CONSTRAINT `localAdminAccounts_username_unique` UNIQUE(`username`),
	CONSTRAINT `localAdminAccounts_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE no action
);
--> statement-breakpoint
CREATE TABLE `localAdminSetup` (
	`id` int unsigned NOT NULL,
	`consumed` boolean NOT NULL DEFAULT false,
	`consumedAt` timestamp,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `localAdminSetup_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
INSERT INTO `localAdminSetup` (`id`, `consumed`) VALUES (1, false);
