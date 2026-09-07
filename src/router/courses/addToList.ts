import type { Request, Response } from "express";
import { eq, not } from "drizzle-orm";
import { db } from "../../db/connection";
import { courseTable } from "../../db/schema/course";

/** START ROUTER HEADER
 * @name: add to list
 * @level: user
 * @route: /course/addToList
 * @method: POST
 */
export default async function addToLists(
    req: Request<any>,
    res: Response<any>,
) {
    try {
        // Nothing to work with: bail out early instead of crashing downstream.
        if (!req.body || !req.body.data) {
            return res.status(400).json({ ok: false, message: "Parameters data is empty" });
        }
        const { data } = req.body;

        const id = data.id;
        if (!id) {
            return res.status(400).json({ ok: false, message: "Id is required" });
        }

        const updatedAt = new Date();

        try {
            // Toggle the flag in SQL (not(onList)) rather than reading then writing:
            // this keeps the flip atomic and avoids losing updates under concurrency.
            const [course] = await db
                .update(courseTable)
                .set({ onList: not(courseTable.onList), updatedAt })
                .where(eq(courseTable.id, id))
                .returning();

            // No row matched the id: the update silently updated 0 rows.
            if (!course) {
                return res.status(404).json({ ok: false, message: "Course not found" });
            }
            return res.status(200).json({
                ok: true,
                message: "Course add or remove from list successfully",
                data: { id: course.id },
            });
        } catch (error: any) {
            // Re-raise so the outer handler maps it to a 500. No partial state is
            // committed here because a failed UPDATE is rolled back as a whole.
            throw error;
        }
    } catch (error) {
        console.error(error);
        return res.status(500).json({ ok: false, message: "Internal server error" });
    }
}
