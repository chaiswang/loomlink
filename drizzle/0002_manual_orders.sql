CREATE TABLE `orderEvents` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`orderId` varchar(36) NOT NULL,
	`kind` enum('created','payment','fulfillment','shipping') NOT NULL,
	`fromState` varchar(64),
	`toState` varchar(128) NOT NULL,
	`actorOpenId` varchar(64),
	`actorRole` enum('user','staff','admin','customer') NOT NULL,
	`note` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `orderEvents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `orderItems` (
	`id` varchar(36) NOT NULL,
	`orderId` varchar(36) NOT NULL,
	`productId` varchar(36) NOT NULL,
	`names` json NOT NULL,
	`quantity` int unsigned NOT NULL,
	`unitPriceLak` bigint unsigned NOT NULL,
	`lineTotalLak` bigint unsigned NOT NULL,
	CONSTRAINT `orderItems_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` varchar(36) NOT NULL,
	`reference` varchar(35) NOT NULL,
	`idempotencyKey` varchar(36) NOT NULL,
	`requestHash` varchar(64) NOT NULL,
	`language` enum('lo','th','en','vi') NOT NULL,
	`customerName` varchar(200) NOT NULL,
	`contact` varchar(200) NOT NULL,
	`deliveryAddress` text NOT NULL,
	`customerNote` text NOT NULL,
	`itemCount` int unsigned NOT NULL,
	`subtotalLak` bigint unsigned NOT NULL,
	`shippingLak` bigint unsigned,
	`paymentState` enum('unpaid','reported','verified','rejected') NOT NULL DEFAULT 'unpaid',
	`fulfillmentState` enum('pending','supplier_ordered','in_transit_vietnam','halfway','arrived_laos','laos_warehouse','local_delivery','delivered') NOT NULL DEFAULT 'pending',
	`paymentReport` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `orders_reference_unique` UNIQUE(`reference`),
	CONSTRAINT `orders_idempotencyKey_unique` UNIQUE(`idempotencyKey`)
);
--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `role` enum('user','staff','admin') NOT NULL DEFAULT 'user';--> statement-breakpoint
ALTER TABLE `orderEvents` ADD CONSTRAINT `orderEvents_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orderItems` ADD CONSTRAINT `orderItems_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;