import { integer, timestamp, uuid, smallint, boolean } from "drizzle-orm/pg-core";
import { date, pgTable, text } from "drizzle-orm/pg-core";
import { courseTable } from "./course";

export const questionTable = pgTable("question", {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    createdAt: timestamp().defaultNow().notNull(),
    updatedAt: timestamp().defaultNow().notNull(),
    question: text().notNull().unique(),
    source: text().notNull(),
    history: text().notNull(),
    answer: text().notNull(),
    grade: smallint().notNull().default(0),
    type: text().notNull().default("Text"),
    courseId: integer("course_id").notNull().references(() => courseTable.id),
    // Suivi de révision : remplace la file de repos en mémoire du ChooseAlgo.
    // null = jamais posée ; lastCorrect null = jamais répondu.
    lastAskedAt: timestamp("last_asked_at"),
    askCount: integer("ask_count").notNull().default(0),
    lastCorrect: boolean("last_correct"),
});

