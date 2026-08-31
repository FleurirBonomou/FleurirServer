import { boolean, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { questionTable } from "./question";

/**
 * Journal des réponses (event sourcing) : une ligne = une réponse à une
 * question, immuable, créée par le client (téléphone ou ordinateur).
 * L'UUID est généré CÔTÉ CLIENT : c'est la clé d'idempotence de la sync —
 * un même événement re-synchronisé (retry) ne compte qu'une seule fois.
 * L'état de la question (grade, askCount, lastAskedAt, lastCorrect) est un
 * agrégat recalculé à partir de ces événements (voir src/algo/answerEvent.ts).
 */
export const answerEventTable = pgTable(
    "answer_event",
    {
        id: uuid("id").primaryKey(),
        questionId: integer("question_id")
            .notNull()
            .references(() => questionTable.id),
        correct: boolean("correct").notNull(),
        answeredAt: timestamp("answered_at").notNull(),
        device: text("device").notNull(),
        createdAt: timestamp("created_at").notNull().defaultNow(),
    },
    (table) => [index("answer_event_question_id_idx").on(table.questionId)],
);
