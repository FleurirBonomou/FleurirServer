import type { Request, Response } from "express";
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, type SQL } from "drizzle-orm";
import { db } from "../../db/connection";
import { questionTable } from "../../db/schema/question";
import { courseTable } from "../../db/schema/course";

/** START ROUTER HEADER
 * @name: list questions
 * @level: user
 * @route: /question/list
 * @method: GET
 */

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

const SORT_COLUMNS = {
    grade: questionTable.grade,
    createdAt: questionTable.createdAt,
    updatedAt: questionTable.updatedAt,
} as const;

type SortField = keyof typeof SORT_COLUMNS;
type SortDirection = "asc" | "desc";

function queryString(value: unknown): string | undefined {
    if (typeof value === "string") return value;
    if (Array.isArray(value) && typeof value[0] === "string") return value[0];
    return undefined;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
    if (raw === undefined) return fallback;
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseSortField(raw: string | undefined): SortField {
    return raw === "grade" || raw === "createdAt" || raw === "updatedAt"
        ? raw
        : "updatedAt";
}

function parseSortDirection(raw: string | undefined): SortDirection {
    return raw === "asc" || raw === "desc" ? raw : "desc";
}

/** Échappe les jokers LIKE/ILIKE saisis par l'utilisateur. */
function escapeLike(value: string): string {
    return value.replace(/[\\%_]/g, "\\$&");
}

export default async function listQuestions(
    req: Request<any>,
    res: Response<any>,
) {
    try {
        const page = parsePositiveInt(queryString(req.query.page), 1);
        const pageSize = Math.min(
            parsePositiveInt(queryString(req.query.pageSize), DEFAULT_PAGE_SIZE),
            MAX_PAGE_SIZE,
        );

        const rawCourseId = queryString(req.query.courseId);
        let courseId: number | undefined;
        if (rawCourseId !== undefined && rawCourseId !== "") {
            const parsedCourseId = Number(rawCourseId);
            if (!Number.isInteger(parsedCourseId) || parsedCourseId < 0) {
                return res.status(400).json({ ok: false, message: "Invalid courseId" });
            }
            courseId = parsedCourseId;
        }

        const rawGrade = queryString(req.query.grade);
        let grade: number | undefined;
        if (rawGrade !== undefined && rawGrade !== "") {
            const parsedGrade = Number(rawGrade);
            if (!Number.isInteger(parsedGrade) || parsedGrade < 0 || parsedGrade > 3) {
                return res.status(400).json({ ok: false, message: "Invalid grade" });
            }
            grade = parsedGrade;
        }

        const search = (queryString(req.query.search) ?? "").trim();
        const questionSearch = (queryString(req.query.question) ?? "").trim();
        const sourceSearch = (queryString(req.query.source) ?? "").trim();
        const answerSearch = (queryString(req.query.answer) ?? "").trim();

        const toTerms = (value: string): string[] =>
            value
                .split(/\s+/)
                .filter((term) => term.length > 0)
                .slice(0, 20);

        const terms = toTerms(search);
        const questionTerms = toTerms(questionSearch);
        const sourceTerms = toTerms(sourceSearch);
        const answerTerms = toTerms(answerSearch);

        const conditions: SQL[] = [isNull(questionTable.deletedAt)];

        if (courseId !== undefined) {
            conditions.push(eq(questionTable.courseId, courseId));
        }

        if (grade !== undefined) {
            conditions.push(eq(questionTable.grade, grade));
        }

        const courseOnList = queryString(req.query.courseOnList) === "true";
        if (courseOnList) {
            conditions.push(
                inArray(
                    questionTable.courseId,
                    db.select({ id: courseTable.id }).from(courseTable).where(eq(courseTable.onList, true))
                )
            );
        }

        // Chaque mot doit apparaître dans la question, la source ou la réponse.
        for (const term of terms) {
            const pattern = `%${escapeLike(term)}%`;
            const termCondition = or(
                ilike(questionTable.question, pattern),
                ilike(questionTable.source, pattern),
                ilike(questionTable.answer, pattern),
            );
            if (termCondition) conditions.push(termCondition);
        }

        for (const term of questionTerms) {
            conditions.push(ilike(questionTable.question, `%${escapeLike(term)}%`));
        }

        for (const term of sourceTerms) {
            conditions.push(ilike(questionTable.source, `%${escapeLike(term)}%`));
        }

        for (const term of answerTerms) {
            conditions.push(ilike(questionTable.answer, `%${escapeLike(term)}%`));
        }

        const where = and(...conditions);

        const [totalRow] = await db
            .select({ total: count() })
            .from(questionTable)
            .where(where);
        const total = Number(totalRow?.total ?? 0);

        const sortBy = parseSortField(queryString(req.query.sortBy));
        const sortDir = parseSortDirection(queryString(req.query.sortDir));
        const sortColumn = SORT_COLUMNS[sortBy];
        const orderBy = sortDir === "asc" ? asc(sortColumn) : desc(sortColumn);

        const items = await db
            .select()
            .from(questionTable)
            .where(where)
            .orderBy(orderBy, desc(questionTable.id))
            .limit(pageSize)
            .offset((page - 1) * pageSize);

        const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);

        return res.status(200).json({
            ok: true,
            message: "Questions list",
            data: {
                items,
                total,
                page,
                pageSize,
                totalPages,
            },
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ ok: false, message: "Internal server error" });
    }
}
