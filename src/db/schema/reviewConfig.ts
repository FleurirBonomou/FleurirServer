import { boolean, integer, pgTable, smallint } from "drizzle-orm/pg-core";

/**
 * Réglages du tirage de questions (une seule ligne). Les valeurs par défaut
 * correspondent au comportement historique de l'algo ; elles servent aussi de
 * seed au démarrage du serveur (voir src/config/reviewConfig.ts).
 */
export const reviewConfigTable = pgTable("review_config", {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    neverAskedAgeDays: integer("never_asked_age_days").notNull().default(7),
    recencyUnitHours: integer("recency_unit_hours").notNull().default(1),
    failureBonus: integer("failure_bonus").notNull().default(2),
    weightGrade0: integer("weight_grade_0").notNull().default(10),
    weightGrade1: integer("weight_grade_1").notNull().default(5),
    weightGrade2: integer("weight_grade_2").notNull().default(2),
    weightGrade3: integer("weight_grade_3").notNull().default(1),
    wrongResetGrade: smallint("wrong_reset_grade").notNull().default(0),
    maxGrade: smallint("max_grade").notNull().default(3),
    dailyQuestionGoal: integer("daily_question_goal").notNull().default(100),
    useList: boolean("use_list").notNull().default(false),
});
