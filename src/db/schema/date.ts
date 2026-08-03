import { date, integer, pgTable } from "drizzle-orm/pg-core";

/**
 * Statistiques journalières de révision : une ligne par jour, où le jour est la
 * clé primaire. Les compteurs sont incrémentés à chaque réponse enregistrée
 * (voir /question/answer) : nombre de questions répondues dans la journée et
 * nombre de bonnes réponses sur la même journée.
 */
export const dailyAnswerTable = pgTable("date", {
    day: date("day", { mode: "string" }).primaryKey(),
    answeredCount: integer("answered_count").notNull().default(0),
    correctCount: integer("correct_count").notNull().default(0),
});

/** Jour local courant, au format YYYY-MM-DD (utilisé comme clé de la table). */
export function localDay(value: Date = new Date()): string {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}
