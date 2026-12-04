import type { Request, Response } from "express";
import { and, isNull, eq, inArray } from "drizzle-orm";
import { db } from "../../db/connection";
import { questionTable } from "../../db/schema/question";
import { dailyAnswerTable, localDay } from "../../db/schema/date";
import { getReviewConfig } from "../../config/reviewConfig";
import {
    chooseNextQuestion,
    type ChooseQuestionCandidate,
    type QuestionGrade,
} from "../../algo/chooseQuestion";
import { courseTable } from "../../db/schema/course";

/** START ROUTER HEADER
 * @name: get next question
 * @level: user
 * @route: /question/next
 * @method: GET
 */
export default async function getNextQuestion(
    req: Request<any>,
    res: Response<any>,
) {
    // Le cours est optionnel : sans paramètre, on pioche dans toutes les questions
    // (ou, si config.useList, uniquement dans les cours marqués onList).
    const rawCourseId = req.query.courseId !== undefined ? Number(req.query.courseId) : undefined;
    const courseId = rawCourseId !== undefined && Number.isInteger(rawCourseId) ? rawCourseId : undefined;

    // Statistiques du jour (une ligne par jour dans la table `date`) : renvoyées
    // avec la question, pour que le header de session puisse afficher
    // `correct_count / answered_count` sans requête supplémentaire.
    const [dayStats] = await db
        .select({
            answeredCount: dailyAnswerTable.answeredCount,
            correctCount: dailyAnswerTable.correctCount,
        })
        .from(dailyAnswerTable)
        .where(eq(dailyAnswerTable.day, localDay()));
    const stats = {
        answeredCount: dayStats?.answeredCount ?? 0,
        correctCount: dayStats?.correctCount ?? 0,
        dailyQuestionGoal: getReviewConfig().dailyQuestionGoal,
    };
    const config = getReviewConfig();
    const conditions = [
        isNull(questionTable.deletedAt),
        courseId !== undefined
            ? eq(questionTable.courseId, courseId)
            : config.useList
              ? inArray(
                    questionTable.courseId,
                    db
                        .select({ id: courseTable.id })
                        .from(courseTable)
                        .where(eq(courseTable.onList, true)),
                )
              : undefined,
    ]
    const rows = await db
        .select({
            id: questionTable.id,
            grade: questionTable.grade,
            lastAskedAt: questionTable.lastAskedAt,
            askCount: questionTable.askCount,
            lastCorrect: questionTable.lastCorrect,
        })
        .from(questionTable)
        .where(and(...conditions));

    const candidates: ChooseQuestionCandidate[] = rows.map((row) => ({
        id: row.id,
        grade: row.grade as QuestionGrade,
        lastAskedAt: row.lastAskedAt,
        askCount: row.askCount,
        lastCorrect: row.lastCorrect,
    }));

    const nextId = chooseNextQuestion(candidates, { config: getReviewConfig() });
    if (nextId === null) {
        return res.status(200).json({
            ok: true,
            message: "No question available",
            data: { question: null, stats },
        });
    }

    const [question] = await db
        .select()
        .from(questionTable)
        .where(eq(questionTable.id, nextId));
    return res.status(200).json({ ok: true, message: "Next question", data: { question, stats } });
}
