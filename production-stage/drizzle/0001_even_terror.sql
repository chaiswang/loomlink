CREATE TABLE `productImages` (
	`key` varchar(255) NOT NULL,
	`uploaderOpenId` varchar(64) NOT NULL,
	`mimeType` enum('image/jpeg','image/png','image/webp') NOT NULL,
	`sizeBytes` int unsigned NOT NULL,
	`originalFileName` varchar(255),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `productImages_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` varchar(36) NOT NULL,
	`names` json NOT NULL,
	`descriptions` json NOT NULL,
	`category` enum('men','women','streetwear') NOT NULL,
	`prices` json NOT NULL,
	`imageKey` varchar(255),
	`color` varchar(7) NOT NULL DEFAULT '#ded6c6',
	`bestSeller` boolean NOT NULL DEFAULT false,
	`newArrival` boolean NOT NULL DEFAULT false,
	`published` boolean NOT NULL DEFAULT false,
	`isSample` boolean NOT NULL DEFAULT false,
	`deletedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `products_id` PRIMARY KEY(`id`)
);
