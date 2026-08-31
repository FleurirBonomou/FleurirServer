import { integer, timestamp, uuid, smallint, boolean } from "drizzle-orm/pg-core";
import { date, pgTable, text } from "drizzle-orm/pg-core";
import { courseTable } from "./course";
import { randomUUID } from "node:crypto";

export const questionTable = pgTable("question", {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid('public_id')
        .$defaultFn(() => randomUUID())
        .notNull()
        .unique(),
    flagged: boolean('flagged').notNull().default(false),
    createdAt: timestamp().defaultNow().notNull(),
    updatedAt: timestamp().defaultNow().notNull(),
    question: text('question').notNull().unique(),
    source: text('source').notNull(),
    history: text('history').notNull(),
    answer: text('answer').notNull(),
    grade: smallint('grade').notNull().default(0),
    type: text('type').notNull().default("Text"),
    courseId: integer('course_id').notNull().references(() => courseTable.id),
    // Suivi de révision : remplace la file de repos en mémoire du ChooseAlgo.
    // null = jamais posée ; lastCorrect null = jamais répondu.
    lastAskedAt: timestamp('last_asked_at'),
    askCount: integer('ask_count').notNull().default(0),
    lastCorrect: boolean('last_correct'),
    // Soft delete : NULL = active, timestamp = supprimée (tombstone).
    // On ne fait jamais de DELETE physique pour préserver answer_event et les stats.
    deletedAt: timestamp('deleted_at'),
});

