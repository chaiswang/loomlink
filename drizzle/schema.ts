import {
  boolean,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";
import type { Language } from "../shared/i18n";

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
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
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
