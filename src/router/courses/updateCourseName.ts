import type { Request, Response } from "express";
import { db } from "../../db/connection";
import { courseTable } from "../../db/schema/course";
import { eq } from "drizzle-orm";

/** START ROUTER HEADER
 * @name: update course name
 * @level: user
 * @route: /course/updateName
 * @method: PATCH
 */
export default async function updateCourseName(
    req: Request<any>,
    res: Response<any>,
) {
    try {
        if (!req.body || !req.body.data) {
            res.status(400).json({ ok: false, message: "Parameters data is empty" });
            return;
        }
        const { data } = req.body;
        if (!data.newName || !data.lastName) {
            return res.status(400).json({ok: false, message: "Course new and last names are required"})
        }
        try {
            const [course] = await db
                .update(courseTable)
                .set({name: data.newName})
                .where(eq(courseTable.name, data.lastName))
                .returning();
            if (!course) {
                return res.status(404).json({ ok: false, message: "Course not found" });
            } else {
                return res.status(200).json({ ok: true, message: "Course updated", data: { id: course.id } });
            }
        } catch (error: any) {
            if (error.cause?.code === '23505') {
                return res.status(409).json({ ok: false, message: "Course name already taken" });
            }
            throw error;
        }
    } catch (error) {
        console.error(error);
        return res.status(500).json({ ok: false, message: "Internal server error" });
    }
}
