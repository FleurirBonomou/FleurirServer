import { pgTable, uuid, text, pgEnum } from "drizzle-orm/pg-core"

export const httpMethodeEnum = pgEnum("http_methode", [
  "GET",
  "HEAD",
  "OPTIONS",
  "TRACE",
  "PUT",
  "DELETE",
  "POST",
  "PATCH",
  "CONNECT",
]);

export const routesTable = pgTable("routes", {
    id: uuid().defaultRandom().primaryKey(),
    name: text().notNull().unique(),
    method: httpMethodeEnum().notNull(),
    routes: text().notNull(),
    path: text().notNull(),
})