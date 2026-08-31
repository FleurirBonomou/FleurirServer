import type { Request, Response } from "express";
import { and, eq, isNull, not } from "drizzle-orm";
import { db } from "../../db/connection";
import { questionTable } from "../../db/schema/question";

/** START ROUTER HEADER
 * @name: get all questions
 * @level: user
 * @route: /question/all
 * @method: GET
 */
export default async function getAllQuestions(
    req: Request<any>,
    res: Response<any>,
) {
    try {
        const rawCourseId = req.query.courseId !== undefined ? Number(req.query.courseId) : undefined;
        const courseId = rawCourseId !== undefined && Number.isInteger(rawCourseId) ? rawCourseId : undefined;

        // Questions ACTIVES uniquement (soft delete : on exclut deleted_at NOT NULL).
        // La question supprimée reste en base (tombstone) mais ne doit plus
        // apparaître dans la liste, sinon le mobile la garderait éternellement.
        const questions = await db
            .select()
            .from(questionTable)
            .where(
                courseId !== undefined
                    ? (and(isNull(questionTable.deletedAt), eq(questionTable.courseId, courseId)))
                    : isNull(questionTable.deletedAt),
            );

        // Tombstones : la liste des publicId supprimés, renvoyée séparément pour
        // que le mobile puisse « pruner » localement les lignes disparues.
        const deletedRows = await db
            .select({ publicId: questionTable.publicId, deletedAt: questionTable.deletedAt })
            .from(questionTable)
            .where(not(isNull(questionTable.deletedAt)));

        return res.status(200).json({
            ok: true,
            message: "All questions",
            data: questions,
            deleted: deletedRows.map((row) => ({ publicId: row.publicId, deletedAt: row.deletedAt })),
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ ok: false, message: "Internal server error" });
    }
}
