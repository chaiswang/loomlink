import {
  boolean,
  bigint,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";
import type { Language } from "../shared/i18n";
import type { PaymentSlip } from "../shared/orders";

export type LocalizedProductText = Record<Language, string>;
export type ProductPriceTiers = [number, number, number, number];
export type ProductCategory = "men" | "women" | "streetwear";

/** Core user table backing the existing Manus OAuth flow. */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "staff", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/** Completed object-storage uploads and the admin identity that uploaded them. */
export const productImages = mysqlTable("productImages", {
  key: varchar("key", { length: 255 }).primaryKey(),
  uploaderOpenId: varchar("uploaderOpenId", { length: 64 }).notNull(),
  mimeType: mysqlEnum("mimeType", [
    "image/jpeg",
    "image/png",
    "image/webp",
  ]).notNull(),
  sizeBytes: int("sizeBytes", { unsigned: true }).notNull(),
  originalFileName: varchar("originalFileName", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Product catalog; deleted rows are retained so seed operations never recreate them. */
export const products = mysqlTable("products", {
  id: varchar("id", { length: 36 }).primaryKey(),
  names: json("names").$type<LocalizedProductText>().notNull(),
  descriptions: json("descriptions").$type<LocalizedProductText>().notNull(),
  category: mysqlEnum("category", ["men", "women", "streetwear"]).notNull(),
  prices: json("prices").$type<ProductPriceTiers>().notNull(),
  imageKey: varchar("imageKey", { length: 255 }),
  color: varchar("color", { length: 7 }).default("#ded6c6").notNull(),
  bestSeller: boolean("bestSeller").default(false).notNull(),
  newArrival: boolean("newArrival").default(false).notNull(),
  published: boolean("published").default(false).notNull(),
  isSample: boolean("isSample").default(false).notNull(),
  deletedAt: timestamp("deletedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Product = typeof products.$inferSelect;
export type InsertProduct = typeof products.$inferInsert;
export type ProductImage = typeof productImages.$inferSelect;

export type StoredPaymentReport = {
  amountLak: number;
  transferredAt: string;
  reference: string;
  note: string;
  reportedAt: string;
  slip?: PaymentSlip;
};

export const orders = mysqlTable("orders", {
  id: varchar("id", { length: 36 }).primaryKey(),
  reference: varchar("reference", { length: 35 }).notNull().unique(),
  idempotencyKey: varchar("idempotencyKey", { length: 36 }).notNull().unique(),
  requestHash: varchar("requestHash", { length: 64 }).notNull(),
  language: mysqlEnum("language", ["lo", "th", "en", "vi"]).notNull(),
  customerName: varchar("customerName", { length: 200 }).notNull(),
  contact: varchar("contact", { length: 200 }).notNull(),
  deliveryAddress: text("deliveryAddress").notNull(),
  customerNote: text("customerNote").notNull(),
  itemCount: int("itemCount", { unsigned: true }).notNull(),
  subtotalLak: bigint("subtotalLak", {
    mode: "number",
    unsigned: true,
  }).notNull(),
  shippingLak: bigint("shippingLak", { mode: "number", unsigned: true }),
  paymentState: mysqlEnum("paymentState", [
    "unpaid",
    "reported",
    "verified",
    "rejected",
  ])
    .default("unpaid")
    .notNull(),
  fulfillmentState: mysqlEnum("fulfillmentState", [
    "pending",
    "supplier_ordered",
    "in_transit_vietnam",
    "halfway",
    "arrived_laos",
    "laos_warehouse",
    "local_delivery",
    "delivered",
  ])
    .default("pending")
    .notNull(),
  paymentReport: json("paymentReport").$type<StoredPaymentReport | null>(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const orderItems = mysqlTable("orderItems", {
  id: varchar("id", { length: 36 }).primaryKey(),
  orderId: varchar("orderId", { length: 36 })
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  productId: varchar("productId", { length: 36 }).notNull(),
  names: json("names").$type<LocalizedProductText>().notNull(),
  quantity: int("quantity", { unsigned: true }).notNull(),
  unitPriceLak: bigint("unitPriceLak", {
    mode: "number",
    unsigned: true,
  }).notNull(),
  lineTotalLak: bigint("lineTotalLak", {
    mode: "number",
    unsigned: true,
  }).notNull(),
});

export const orderEvents = mysqlTable("orderEvents", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  orderId: varchar("orderId", { length: 36 })
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  kind: mysqlEnum("kind", [
    "created",
    "payment",
    "fulfillment",
    "shipping",
  ]).notNull(),
  fromState: varchar("fromState", { length: 64 }),
  toState: varchar("toState", { length: 128 }).notNull(),
  actorOpenId: varchar("actorOpenId", { length: 64 }),
  actorRole: mysqlEnum("actorRole", [
    "user",
    "staff",
    "admin",
    "customer",
  ]).notNull(),
  note: text("note"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type OrderEventRow = typeof orderEvents.$inferSelect;
