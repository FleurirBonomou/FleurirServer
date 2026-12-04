import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import {
    DEFAULT_REVIEW_CONFIG,
    type QuestionGrade,
    type ReviewConfig,
} from "../algo/chooseQuestion";
import { reviewConfigTable } from "../db/schema/reviewConfig";

export type Db = NodePgDatabase<Record<string, never>> & { $client: Pool }

/**
 * Config courante du tirage, en mémoire. La DB ne sert que de persistance :
 * `loadReviewConfig` au démarrage, `saveReviewConfig` à chaque modification.
 */
let current: ReviewConfig = DEFAULT_REVIEW_CONFIG

/** Config utilisée par les routes (getNextQuestion, answerQuestion). */
export function getReviewConfig(): ReviewConfig {
    return current
}

/** Charge la config depuis la DB (seed avec les défauts si la table est vide). */
export async function loadReviewConfig(db: Db): Promise<void> {
    const [row] = await db.select().from(reviewConfigTable).limit(1)
    if (!row) {
        await db.insert(reviewConfigTable).values(toDbValues(DEFAULT_REVIEW_CONFIG))
        current = DEFAULT_REVIEW_CONFIG
        return
    }
    current = toConfig(row)
}

/** Persiste la config (upsert de la ligne unique) et met à jour la mémoire. */
export async function saveReviewConfig(db: Db, config: ReviewConfig): Promise<ReviewConfig> {
    const [row] = await db.select({ id: reviewConfigTable.id }).from(reviewConfigTable).limit(1)
    if (row) {
        await db
            .update(reviewConfigTable)
            .set(toDbValues(config))
            .where(eq(reviewConfigTable.id, row.id))
    } else {
        await db.insert(reviewConfigTable).values(toDbValues(config))
    }
    current = { ...config }
    return current
}

function toDbValues(config: ReviewConfig) {
    return {
        neverAskedAgeDays: config.neverAskedAgeDays,
        recencyUnitHours: config.recencyUnitHours,
        failureBonus: config.failureBonus,
        weightGrade0: config.weightGrade0,
        weightGrade1: config.weightGrade1,
        weightGrade2: config.weightGrade2,
        weightGrade3: config.weightGrade3,
        wrongResetGrade: config.wrongResetGrade,
        maxGrade: config.maxGrade,
        dailyQuestionGoal: config.dailyQuestionGoal,
        useList: config.useList,
    }
}

function toConfig(row: typeof reviewConfigTable.$inferSelect): ReviewConfig {
    return {
        neverAskedAgeDays: row.neverAskedAgeDays,
        recencyUnitHours: row.recencyUnitHours,
        failureBonus: row.failureBonus,
        weightGrade0: row.weightGrade0,
        weightGrade1: row.weightGrade1,
        weightGrade2: row.weightGrade2,
        weightGrade3: row.weightGrade3,
        wrongResetGrade: row.wrongResetGrade as QuestionGrade,
        maxGrade: row.maxGrade as QuestionGrade,
        dailyQuestionGoal: row.dailyQuestionGoal,
        useList: row.useList,
    }
}
