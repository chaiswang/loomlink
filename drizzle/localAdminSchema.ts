import {
  boolean,
  int,
  json,
  mysqlTable,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import type { AdminPermission } from "../shared/adminPermissions";
import { users } from "./schema";

/** Stage2-only credentials. This file is intentionally not imported by schema.ts. */
export const localAdminAccounts = mysqlTable(
  "localAdminAccounts",
  {
    userId: int("userId")
      .primaryKey()
      .references(() => users.id, { onDelete: "restrict" }),
    username: varchar("username", { length: 64 }).notNull(),
    passwordHash: varchar("passwordHash", { length: 256 }).notNull(),
    isSuperAdmin: boolean("isSuperAdmin").default(false).notNull(),
    permissions: json("permissions").$type<AdminPermission[]>().notNull(),
    mustChangePassword: boolean("mustChangePassword").default(true).notNull(),
    sessionVersion: int("sessionVersion", { unsigned: true }).default(0).notNull(),
    disabledAt: timestamp("disabledAt"),
    failedAttempts: int("failedAttempts", { unsigned: true }).default(0).notNull(),
    lockedUntil: timestamp("lockedUntil"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    usernameUnique: uniqueIndex("localAdminAccounts_username_unique").on(
      table.username,
    ),
  }),
);

/** Inserted exactly once by the Stage2-only migration; never initialized at runtime. */
export const localAdminSetup = mysqlTable("localAdminSetup", {
  id: int("id", { unsigned: true }).primaryKey(),
  consumed: boolean("consumed").default(false).notNull(),
  consumedAt: timestamp("consumedAt"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
