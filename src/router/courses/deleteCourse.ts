import type { Request, Response } from "express";
import { log } from "../../tools/log";
import { db } from "../../db/connection";
import { courseTable } from "../../db/schema/course";
import { questionTable } from "../../db/schema/question";
import { and, eq, exists, notExists, sql } from "drizzle-orm";

/** START ROUTER HEADER
 * @name: delete courses
 * @level: user
 * @route: /course/delete
 * @method: DELETE
 */
export default async function deleteCourse(
    req: Request<any>,
    res: Response<any>,
) {
    if (!req.body || !req.body.data) {
        log("WARNING", "Parameters data is empty", res, req, 400);
        return res.status(400).json({ ok: false, message: "Parameters data is empty" });
    }

    const { data } = req.body;
    const id = data?.id;

    if (!id) {
        log("WARNING", "Course id is required", res, req, 400);
        return res.status(400).json({ ok: false, message: "Course id is required" });
    }

    const info = db.$with("info").as(
        db
            .select({
                id: courseTable.id,
                hasQuestions: exists(
                    db
                        .select({ one: sql`1` })
                        .from(questionTable)
                        .where(eq(questionTable.courseId, courseTable.id)),
                ).as("hasQuestions"),
            })
            .from(courseTable)
            .where(eq(courseTable.id, id)),
    );

    const removed = db.$with("removed").as(
        db
            .delete(courseTable)
            .where(
                and(
                    eq(courseTable.id, id),
                    notExists(
                        db
                            .select({ one: sql`1` })
                            .from(questionTable)
                            .where(eq(questionTable.courseId, courseTable.id)),
                    ),
                ),
            )
            .returning({ id: courseTable.id }),
    );

    const [row] = await db
        .with(info, removed)
        .select({
            id: info.id,
            hasQuestions: info.hasQuestions,
            deletedId: removed.id,
        })
        .from(info)
        .leftJoin(removed, eq(info.id, removed.id));

    if (!row) {
        log("WARNING", `Course ${id} not found`, res, req, 404);
        return res.status(404).json({ ok: false, message: "Course not found" });
    }

    if (!row.deletedId) {
        log("WARNING", `Course ${id} has questions, cannot delete`, res, req, 409);
        return res.status(409).json({ ok: false, message: "Course has questions, cannot delete" });
    }

    log("INFO", `Course ${id} deleted`, res, req, 200);
    return res.status(200).json({ ok: true, message: "Course deleted", data: { id: row.deletedId } });
}
