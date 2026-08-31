import type { Request, Response } from "express";
import { db } from "../../db/connection";
import { questionTable } from "../../db/schema/question";
import { QUESTION_TYPES, QUESTION_TYPES_WITHOUT_ANSWER } from "../../shared/questionTypes";

/** START ROUTER HEADER
 * @name: create question
 * @level: user
 * @route: /question/create
 * @method: POST
 */
export default async function createQuestion(
    req: Request<any>,
    res: Response<any>,
) {
    if (!req.body || !req.body.data) {
        res.status(400).json({ ok: false, message: "Parameters data is empty" });
        return;
    }
    const { data } = req.body;
    // Le type est facultatif (défaut "Text") mais doit faire partie de la liste connue.
    const questionType = data.type ?? "Text";
    if (!QUESTION_TYPES.some((t) => t === questionType)) {
        return res.status(400).json({ ok: false, message: "Invalid question type" });
    }
    // Vrai/Faux n'ont pas de réponse ni d'historique : ces champs ne sont
    // obligatoires que pour les autres types.
    const requiresAnswer = !QUESTION_TYPES_WITHOUT_ANSWER.has(questionType);
    if (
        !data.question ||
        !data.source ||
        !data.courseId ||
        (requiresAnswer && (!data.answer || !data.history))
    ) {
        return res.status(400).json({ok: false, message: "Question, source, history, answer and courseId are required"})
    }
    try {
        const [question] = await db
            .insert(questionTable)
            .values({
                publicId: data.publicId,
                question: data.question,
                history: data.history ?? "",
                source: data.source,
                answer: data.answer ?? "",
                type: questionType,
                courseId: data.courseId
            })
            .returning();
        if (!question) {
            return res.status(500).json({ ok: false, message: "Question not created" });
        }
        return res.status(200).json({
            ok: true, message: "Question created successfully", 
            data: { id: question.id, publicId: question.publicId }
        });
    } catch (error: any) {
        if (error.cause?.code === '23505') {
            return res.status(409).json({ ok: false, message: "Question already taken" });
        }
        if (error.cause?.code === '23503') {
            return res.status(400).json({ ok: false, message: "Course not found" });
        }
        throw error;
    }
}
