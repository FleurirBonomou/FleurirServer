import type { Request, Response } from "express";
import { eq, sql } from "drizzle-orm";
import { db } from "../../db/connection";
import { questionTable } from "../../db/schema/question";
import { dailyAnswerTable, localDay } from "../../db/schema/date";
import { getReviewConfig } from "../../config/reviewConfig";
import { nextGrade, type QuestionGrade } from "../../algo/chooseQuestion";

/** START ROUTER HEADER
 * @name: answer question
 * @level: user
 * @route: /question/answer
 * @method: POST
 */
export default async function answerQuestion(
    req: Request<any>,
    res: Response<any>,
) {
    if (!req.body || !req.body.data) {
        res.status(400).json({ ok: false, message: "Parameters data is empty" });
        return;
    }
    const { data } = req.body;
    const { questionId, correct } = data;
    if (!Number.isInteger(questionId) || typeof correct !== "boolean") {
        return res.status(400).json({ ok: false, message: "questionId (number) and correct (boolean) are required" });
    }

    const [question] = await db
        .select({ grade: questionTable.grade, askCount: questionTable.askCount })
        .from(questionTable)
        .where(eq(questionTable.id, questionId));
    if (!question) {
        return res.status(404).json({ ok: false, message: "Question not found" });
    }

    // Enregistre le résultat : grade recalculée, date de pose, compteur, dernier verdict.
    const grade = nextGrade(question.grade as QuestionGrade, correct, getReviewConfig());
    const askCount = question.askCount + 1;
    await db
        .update(questionTable)
        .set({
            grade,
            lastAskedAt: new Date(),
            askCount,
            lastCorrect: correct,
            updatedAt: new Date(),
        })
        .where(eq(questionTable.id, questionId));

    // Statistiques journalières : une ligne par jour, clé = jour local. La ligne
    // du jour est créée à la première réponse puis incrémentée à chaque réponse.
    await db
        .insert(dailyAnswerTable)
        .values({ day: localDay(), answeredCount: 1, correctCount: correct ? 1 : 0 })
        .onConflictDoUpdate({
            target: dailyAnswerTable.day,
            set: {
                answeredCount: sql`${dailyAnswerTable.answeredCount} + 1`,
                correctCount: sql`${dailyAnswerTable.correctCount} + ${correct ? 1 : 0}`,
            },
        });

    return res.status(200).json({
        ok: true,
        message: "Answer recorded",
        data: { id: questionId, grade, askCount },
    });
}
