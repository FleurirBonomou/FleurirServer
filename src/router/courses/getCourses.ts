import type { Request, Response } from "express";
import { log } from "../../tools/log";
import { db } from "../../db/connection";
import { courseTable } from "../../db/schema/course";
import { questionTable } from "../../db/schema/question";
import { eq, count, max } from "drizzle-orm";

/** START ROUTER HEADER
 * @name: get courses
 * @level: user
 * @route: /course/get
 * @method: GET
 */
export default async function getCourses(
    req: Request<any>,
    res: Response<any>,
) {
    const rows = await db
        .select({
            id: courseTable.id,
            name: courseTable.name,
            questionCount: count(questionTable.id),
            lastQuestionDate: max(questionTable.createdAt),
            inList: courseTable.onList
        }) 
        .from(courseTable)
        .leftJoin(questionTable, eq(questionTable.courseId, courseTable.id))
        .groupBy(courseTable.id);
    return res.status(200).json({
        ok: true,
        message: "Courses fetched",
        data: rows
    })

}
