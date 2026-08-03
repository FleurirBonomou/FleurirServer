import { integer, timestamp, uuid } from "drizzle-orm/pg-core";
import { date, pgTable, text } from "drizzle-orm/pg-core";

export const logTable = pgTable("log", {
    id: uuid("id").primaryKey().defaultRandom(),
    date: timestamp().notNull().defaultNow(),
    level: text().notNull(),
    message: text(),
    userId: text(),
    requestMethod: text().notNull(),
    requestUrl: text(),
    responseCode: integer(),
});

