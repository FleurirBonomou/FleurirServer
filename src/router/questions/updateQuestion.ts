import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db } from "../../db/connection";
import { questionTable } from "../../db/schema/question";
import { courseTable } from "../../db/schema/course";
import { QUESTION_TYPES_WITHOUT_ANSWER } from "../../shared/questionTypes";

/** START ROUTER HEADER
 * @name: update question
 * @level: user
 * @route: /question/update
 * @method: POST
 */
export default async function updateQuestion(
    req: Request<any>,
    res: Response<any>,
) {
    try {
        if (!req.body || !req.body.data) {
            return res.status(400).json({ ok: false, message: "Parameters data is empty" });
        }
        const { data } = req.body;

        const publicId = data.publicId;
        if (!publicId) {
            return res.status(400).json({ ok: false, message: "publicId is required" });
        }

        // Collecte des champs updatables fournis. Le `type` n'est PAS modifiable :
        // l'update sert uniquement au contenu (et au flag à l'étape 2).
        const set: Record<string, unknown> = {};
        for (const field of ["question", "source", "history", "answer", "courseId", "flagged"] as const) {
            if (data[field] !== undefined) set[field] = data[field];
        }

        if (Object.keys(set).length === 0) {
            return res.status(400).json({ ok: false, message: "No field to update" });
        }

        if (set.courseId !== undefined) {
            if (typeof set.courseId !== "number" || !Number.isInteger(set.courseId)) {
                return res.status(400).json({ ok: false, message: "Invalid courseId" });
            }
            const [course] = await db
                .select({ id: courseTable.id })
                .from(courseTable)
                .where(eq(courseTable.id, set.courseId as number));
            if (!course) {
                return res.status(400).json({ ok: false, message: "Course not found" });
            }
        }

        // On lit la question existante pour connaître son `type` et valider que les
        // champs requis ne sont pas vidés (règle identique à createQuestion).
        const [existing] = await db
            .select({
                type: questionTable.type,
                question: questionTable.question,
                source: questionTable.source,
                history: questionTable.history,
                answer: questionTable.answer,
                courseId: questionTable.courseId,
            })
            .from(questionTable)
            .where(eq(questionTable.publicId, publicId));

        if (!existing) {
            return res.status(404).json({ ok: false, message: "Question not found" });
        }

        const requiresAnswer = !QUESTION_TYPES_WITHOUT_ANSWER.has(existing.type);
        const final: {
            question: string;
            source: string;
            history: string;
            answer: string;
            courseId: number;
        } = {
            question: (set.question as string | undefined) ?? existing.question,
            source: (set.source as string | undefined) ?? existing.source,
            history: (set.history as string | undefined) ?? existing.history,
            answer: (set.answer as string | undefined) ?? existing.answer,
            courseId: (set.courseId as number | undefined) ?? existing.courseId,
        };
        if (
            !final.question ||
            final.question.trim() === "" ||
            !final.source ||
            final.source.trim() === "" ||
            (requiresAnswer && (!final.history || final.history.trim() === "" || !final.answer || final.answer.trim() === ""))
        ) {
            return res.status(400).json({
                ok: false,
                message: "Question, source, history, answer and courseId are required",
            });
        }

        // updatedAt doit être mis à jour explicitement : defaultNow ne s'applique
        // qu'à l'insert, pas à l'update.
        set.updatedAt = new Date();

        try {
            const [question] = await db
                .update(questionTable)
                .set(set)
                .where(eq(questionTable.publicId, publicId))
                .returning();

            if (!question) {
                return res.status(404).json({ ok: false, message: "Question not found" });
            }
            return res.status(200).json({
                ok: true,
                message: "Question updated",
                data: { publicId: question.publicId },
            });
        } catch (error: any) {
            if (error.cause?.code === "23505") {
                return res.status(409).json({ ok: false, message: "Question already taken" });
            }
            if (error.cause?.code === "23503") {
                return res.status(400).json({ ok: false, message: "Course not found" });
            }
            throw error;
        }
    } catch (error) {
        console.error(error);
        return res.status(500).json({ ok: false, message: "Internal server error" });
    }
}
