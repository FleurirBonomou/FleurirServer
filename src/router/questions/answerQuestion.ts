import type { Request, Response } from "express";
import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../../db/connection";
import { questionTable } from "../../db/schema/question";
import { answerEventTable } from "../../db/schema/answerEvent";
import { dailyAnswerTable, localDay } from "../../db/schema/date";
import { getReviewConfig } from "../../config/reviewConfig";
import { aggregateFromEvents } from "../../algo/answerEvent";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const { questionId, correct, eventId, answeredAt, device } = data;
    if (!Number.isInteger(questionId) || typeof correct !== "boolean") {
        return res.status(400).json({ ok: false, message: "questionId (number) and correct (boolean) are required" });
    }

    // Validation optionnelle des champs event.
    const id = eventId !== undefined ? String(eventId) : randomUUID();
    if (eventId !== undefined && (typeof eventId !== "string" || !UUID_PATTERN.test(id))) {
        return res.status(400).json({ ok: false, message: "eventId must be a valid UUID" });
    }
    const eventDate = answeredAt === undefined ? new Date() : new Date(answeredAt);
    if (Number.isNaN(eventDate.getTime())) {
        return res.status(400).json({ ok: false, message: "answeredAt must be a valid date" });
    }
    const eventDevice = (device as string) ?? "desktop";

    const [question] = await db
        .select({ grade: questionTable.grade, askCount: questionTable.askCount })
        .from(questionTable)
        .where(eq(questionTable.id, questionId));
    if (!question) {
        return res.status(404).json({ ok: false, message: "Question not found" });
    }

    // Insert événement (idempotent : même eventId → ne compte qu'une fois).
    const [inserted] = await db
        .insert(answerEventTable)
        .values({
            id,
            questionId,
            correct,
            answeredAt: eventDate,
            device: eventDevice,
        })
        .onConflictDoNothing()
        .returning({ id: answerEventTable.id });

    const isNew = inserted !== undefined;

    // Recalcule l'agrégat depuis tous les événements de la question.
    const events = await db
        .select()
        .from(answerEventTable)
        .where(eq(answerEventTable.questionId, questionId));
    const aggregate = aggregateFromEvents(
        events.map((row) => ({
            id: row.id,
            questionId: row.questionId,
            correct: row.correct,
            answeredAt: row.answeredAt,
            device: row.device,
        })),
        getReviewConfig(),
    );

    await db
        .update(questionTable)
        .set({
            grade: aggregate.grade,
            lastAskedAt: aggregate.lastAskedAt,
            askCount: aggregate.askCount,
            lastCorrect: aggregate.lastCorrect,
            updatedAt: new Date(),
        })
        .where(eq(questionTable.id, questionId));

    // Stats journalières : incrémentée seulement si l'événement est nouveau.
    if (isNew) {
        const day = localDay(eventDate);
        await db
            .insert(dailyAnswerTable)
            .values({ day, answeredCount: 1, correctCount: correct ? 1 : 0 })
            .onConflictDoUpdate({
                target: dailyAnswerTable.day,
                set: {
                    answeredCount: sql`${dailyAnswerTable.answeredCount} + 1`,
                    correctCount: sql`${dailyAnswerTable.correctCount} + ${correct ? 1 : 0}`,
                },
            });
    }

    return res.status(200).json({
        ok: true,
        message: "Answer recorded",
        data: { id: questionId, grade: aggregate.grade, askCount: aggregate.askCount },
    });
}
