import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db } from "../../db/connection";
import { questionTable } from "../../db/schema/question";

/** START ROUTER HEADER
 * @name: delete question
 * @level: user
 * @route: /question/delete
 * @method: POST
 */
export default async function deleteQuestion(
    req: Request<any>,
    res: Response<any>,
) {
    try {
        if (!req.body || !req.body.data) {
            return res.status(400).json({ ok: false, message: "Parameters data is empty" });
        }
        const { publicId } = req.body.data;
        if (!publicId) {
            return res.status(400).json({ ok: false, message: "publicId is required" });
        }

        const [existing] = await db
            .select({ deletedAt: questionTable.deletedAt })
            .from(questionTable)
            .where(eq(questionTable.publicId, publicId));

        // Question inexistante ou déjà supprimée : on renvoie ok:true pour rester
        // idempotent (appeler 2 fois le delete = même résultat, pas d'erreur).
        if (!existing || existing.deletedAt !== null) {
            return res.status(200).json({ ok: true, message: "Question deleted" });
        }

        await db
            .update(questionTable)
            .set({ deletedAt: new Date() })
            .where(eq(questionTable.publicId, publicId));

        return res.status(200).json({ ok: true, message: "Question deleted" });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ ok: false, message: "Internal server error" });
    }
}
