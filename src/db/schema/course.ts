import { integer, timestamp, uuid, boolean } from "drizzle-orm/pg-core";
import { date, pgTable, text } from "drizzle-orm/pg-core";

export const courseTable = pgTable("course", {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    createdAt: timestamp().defaultNow().notNull(),
    updatedAt: timestamp().defaultNow().notNull(),
    name: text().notNull().unique(),
    onList: boolean().default(false).notNull(),
});

