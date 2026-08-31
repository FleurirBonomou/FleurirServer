import type { Request, Response } from "express";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "../../db/connection";
import { answerEventTable } from "../../db/schema/answerEvent";
import { questionTable } from "../../db/schema/question";
import { dailyAnswerTable, localDay } from "../../db/schema/date";
import { getReviewConfig } from "../../config/reviewConfig";
import { aggregateFromEvents, type QuestionAggregate } from "../../algo/answerEvent";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface SyncEvent {
    eventId: string;
    questionId: number;
    correct: boolean;
    answeredAt: Date;
    device: string;
}

/** START ROUTER HEADER
 * @name: sync events
 * @level: user
 * @route: /sync/events
 * @method: POST
 */
export default async function syncEvents(
    req: Request<any>,
    res: Response<any>,
) {
    const { data } = req.body ?? {};
    if (!Array.isArray(data) || data.length === 0) {
        return res.status(200).json({
            ok: true,
            message: "Events synced",
            data: { inserted: 0, ignored: 0, questions: {} },
        });
    }

    const parsed: SyncEvent[] = [];
    for (const raw of data) {
        const event = parseEvent(raw);
        if (!event) {
            return res.status(400).json({ ok: false, message: "Invalid event in batch" });
        }
        parsed.push(event);
    }

    // Dédup intra-lot : même eventId → première occurrence seulement.
    const deduped = [...new Map(parsed.map((e) => [e.eventId, e])).values()];

    const result = await db.transaction(async (tx) => {
        const ids = deduped.map((e) => e.eventId);
        const existing = await tx
            .select({ id: answerEventTable.id })
            .from(answerEventTable)
            .where(inArray(answerEventTable.id, ids));
        const existingIds = new Set(existing.map((row) => row.id));

        const candidates = deduped.filter((e) => !existingIds.has(e.eventId));
        const questionIds = [...new Set(candidates.map((e) => e.questionId))];

        // Événements dont la question a disparu : ignorés (comptés quand même).
        const valid = questionIds.length
            ? await tx
                  .select({ id: questionTable.id })
                  .from(questionTable)
                  .where(inArray(questionTable.id, questionIds))
            : [];
        const validIds = new Set(valid.map((row) => row.id));

        const toInsert = candidates.filter((e) => validIds.has(e.questionId));

        if (toInsert.length > 0) {
            await tx
                .insert(answerEventTable)
                .values(
                    toInsert.map((e) => ({
                        id: e.eventId,
                        questionId: e.questionId,
                        correct: e.correct,
                        answeredAt: e.answeredAt,
                        device: e.device,
                    })),
                )
                .onConflictDoNothing();
        }

        // Recalcule l'état de chaque question touchée depuis tous ses événements.
        const affectedIds = [...new Set(deduped.map((e) => e.questionId))];
        const aggregates = new Map<number, QuestionAggregate>();
        for (const questionId of affectedIds) {
            const rows = await tx
                .select()
                .from(answerEventTable)
                .where(eq(answerEventTable.questionId, questionId));
            const aggregate = aggregateFromEvents(
                rows.map((row) => ({
                    id: row.id,
                    questionId: row.questionId,
                    correct: row.correct,
                    answeredAt: row.answeredAt,
                    device: row.device,
                })),
                getReviewConfig(),
            );
            await tx
                .update(questionTable)
                .set({
                    grade: aggregate.grade,
                    askCount: aggregate.askCount,
                    lastAskedAt: aggregate.lastAskedAt,
                    lastCorrect: aggregate.lastCorrect,
                    updatedAt: new Date(),
                })
                .where(eq(questionTable.id, questionId));
            aggregates.set(questionId, aggregate);
        }

        // Stats journalières : une ligne par jour réel de réponse (même si la
        // sync arrive des semaines plus tard), incrémentée une seule fois.
        const perDay = new Map<string, { answered: number; correct: number }>();
        for (const e of toInsert) {
            const day = localDay(e.answeredAt);
            const entry = perDay.get(day) ?? { answered: 0, correct: 0 };
            entry.answered += 1;
            if (e.correct) entry.correct += 1;
            perDay.set(day, entry);
        }
        for (const [day, counts] of perDay) {
            await tx
                .insert(dailyAnswerTable)
                .values({
                    day,
                    answeredCount: counts.answered,
                    correctCount: counts.correct,
                })
                .onConflictDoUpdate({
                    target: dailyAnswerTable.day,
                    set: {
                        answeredCount: sql`${dailyAnswerTable.answeredCount} + ${counts.answered}`,
                        correctCount: sql`${dailyAnswerTable.correctCount} + ${counts.correct}`,
                    },
                });
        }

        return {
            inserted: toInsert.length,
            ignored: deduped.length - toInsert.length,
            aggregates,
        };
    });

    const questions = Object.fromEntries(
        [...result.aggregates].map(([id, aggregate]) => [
            id,
            { grade: aggregate.grade, askCount: aggregate.askCount },
        ]),
    );

    return res.status(200).json({
        ok: true,
        message: "Events synced",
        data: { inserted: result.inserted, ignored: result.ignored, questions },
    });
}

function parseEvent(raw: unknown): SyncEvent | null {
    if (typeof raw !== "object" || raw === null) return null;
    const { eventId, questionId, correct, answeredAt, device } = raw as Record<string, unknown>;
    if (
        typeof eventId !== "string" ||
        !UUID_PATTERN.test(eventId) ||
        !Number.isInteger(questionId) ||
        typeof correct !== "boolean"
    ) {
        return null;
    }
    if (device !== undefined && typeof device !== "string") return null;
    const parsedDate = answeredAt === undefined ? new Date() : new Date(answeredAt as string);
    if (Number.isNaN(parsedDate.getTime())) return null;
    return {
        eventId,
        questionId: questionId as number,
        correct,
        answeredAt: parsedDate,
        device: (device as string) ?? "desktop",
    };
}
