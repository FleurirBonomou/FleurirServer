import type { Request, Response } from "express";
import { log } from "../../tools/log";
import { db } from "../../db/connection";
import {
  courseTable,
} from "../../db/schema/course";
import { and, eq, inArray, isNotNull, or } from "drizzle-orm";

/** START ROUTER HEADER
 * @name: create course
 * @level: user
 * @route: /course/create
 * @method: POST
 */
export default async function createCourse(
    req: Request<any>,
    res: Response<any>,
) {
    if (!req.body || !req.body.data) {
        log("WARNING", `Parameters data is empty`, res, req, 400);
        res.status(400).json({ ok: false, message: "Parameters data is empty" });
        return;
    }
    const { data } = req.body;
    if (!data.name) {
        log("WARNING", "Course name is required", res, req, 400)
        return res.status(400).json({ok: false, message: "Course name is required"})
    }
    const [course] = await db
        .insert(courseTable)
        .values({ name: data.name})
        .onConflictDoNothing()
        .returning();


    if (!course) {
        // course already exists
        return res.status(409).json({ ok: false, message: "Course already exists" });
    } else {
        return res.status(200).json({ ok: true, message: "Course created", data: { id: course.id } });
    }
}
