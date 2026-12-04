import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { db } from "../../db/connection";
import { app } from "../..";
import { courseTable } from "../../db/schema/course";
import { questionTable } from "../../db/schema/question";

const testName = __filename;
const mainCourseName = testName;
const otherCourseName = "other-" + testName;

async function deleteCourseAndQuestions(courseName: string) {
    const [course] = await db
        .select({ id: courseTable.id })
        .from(courseTable)
        .where(eq(courseTable.name, courseName));

    if (course) {
        await db.delete(questionTable).where(eq(questionTable.courseId, course.id));
        await db.delete(courseTable).where(eq(courseTable.id, course.id));
    }
}

async function cleanup() {
    await deleteCourseAndQuestions(mainCourseName);
    await deleteCourseAndQuestions(otherCourseName);
}

beforeAll(cleanup);

afterEach(cleanup);

afterAll(async () => {
    await cleanup();
    await db.$client.end();
});

async function createCourse(name: string): Promise<number> {
    const res = await request(app)
        .post("/course/create")
        .send({ data: { name } });
    expect(res.status).toBe(200);
    return res.body.data.id as number;
}

async function createQuestion(
    courseId: number,
    overrides: Record<string, unknown> = {},
): Promise<{ id: number; publicId: string }> {
    const res = await request(app)
        .post("/question/create")
        .send({
            data: {
                question: "question-" + crypto.randomUUID(),
                source: "source",
                history: "history",
                answer: "answer",
                courseId,
                ...overrides,
            },
        });
    expect(res.status).toBe(200);
    return res.body.data as { id: number; publicId: string };
}

async function updateQuestion(
    id: number,
    values: { grade?: number; createdAt?: Date; updatedAt?: Date },
): Promise<void> {
    await db.update(questionTable).set(values).where(eq(questionTable.id, id));
}

async function list(query: string) {
    return request(app).get("/question/list" + query);
}

describe("list questions", () => {
    it("should paginate questions and return total/totalPages", async () => {
        const courseId = await createCourse(mainCourseName);
        const createdIds: number[] = [];

        for (let i = 0; i < 25; i++) {
            const question = await createQuestion(courseId, {
                question: `page-${i}-${testName}`,
            });
            createdIds.push(question.id);
        }

        const first = await list(
            `?courseId=${courseId}&page=1&pageSize=20&sortBy=createdAt&sortDir=asc`,
        );
        expect(first.status).toBe(200);
        expect(first.body.ok).toBe(true);
        expect(first.body.data.items).toHaveLength(20);
        expect(first.body.data.total).toBe(25);
        expect(first.body.data.page).toBe(1);
        expect(first.body.data.pageSize).toBe(20);
        expect(first.body.data.totalPages).toBe(2);

        const second = await list(
            `?courseId=${courseId}&page=2&pageSize=20&sortBy=createdAt&sortDir=asc`,
        );
        expect(second.status).toBe(200);
        expect(second.body.data.items).toHaveLength(5);
        expect(second.body.data.page).toBe(2);

        const returnedIds = [
            ...first.body.data.items,
            ...second.body.data.items,
        ].map((question: any) => question.id);
        expect(new Set(returnedIds).size).toBe(25);
        expect(returnedIds.sort((a: number, b: number) => a - b)).toEqual(
            createdIds.sort((a, b) => a - b),
        );
    });

    it("should filter by course", async () => {
        const courseId = await createCourse(mainCourseName);
        const otherCourseId = await createCourse(otherCourseName);

        const mine1 = await createQuestion(courseId, { question: "mine-1-" + testName });
        const mine2 = await createQuestion(courseId, { question: "mine-2-" + testName });
        await createQuestion(otherCourseId, { question: "theirs-" + testName });

        const res = await list(`?courseId=${courseId}`);
        expect(res.status).toBe(200);
        expect(res.body.data.total).toBe(2);
        expect(res.body.data.items).toHaveLength(2);
        expect(res.body.data.items.map((question: any) => question.id).sort()).toEqual(
            [mine1.id, mine2.id].sort(),
        );
        expect(
            res.body.data.items.every((question: any) => question.courseId === courseId),
        ).toBe(true);
    });

    it("should search in question, source and answer (case insensitive)", async () => {
        const courseId = await createCourse(mainCourseName);

        const questionMatch = await createQuestion(courseId, {
            question: "Le Ciel est Bleu " + testName,
            source: "Livret personnel",
            answer: "Oui",
        });
        const answerMatch = await createQuestion(courseId, {
            question: "Autre " + testName,
            source: "Source spéciale",
            answer: "Réponse uniqueXYZ",
        });

        const search = async (term: string) =>
            list(`?courseId=${courseId}&search=${encodeURIComponent(term)}`);

        const byQuestion = await search("ciel");
        expect(byQuestion.status).toBe(200);
        expect(byQuestion.body.data.items.map((question: any) => question.id)).toEqual([
            questionMatch.id,
        ]);

        const bySource = await search("LIVRET");
        expect(bySource.body.data.items.map((question: any) => question.id)).toEqual([
            questionMatch.id,
        ]);

        const byAnswer = await search("uniquexyz");
        expect(byAnswer.body.data.items.map((question: any) => question.id)).toEqual([
            answerMatch.id,
        ]);

        // Plusieurs mots : chacun doit être présent, dans n'importe quel champ.
        const multipleTerms = await search("réponse uniqueXYZ");
        expect(
            multipleTerms.body.data.items.map((question: any) => question.id),
        ).toEqual([answerMatch.id]);
    });

    it("should sort by grade ascending and descending", async () => {
        const courseId = await createCourse(mainCourseName);

        const grade3 = await createQuestion(courseId, { question: "grade-3-" + testName });
        const grade1 = await createQuestion(courseId, { question: "grade-1-" + testName });
        const grade2 = await createQuestion(courseId, { question: "grade-2-" + testName });

        await updateQuestion(grade3.id, { grade: 3 });
        await updateQuestion(grade1.id, { grade: 1 });
        await updateQuestion(grade2.id, { grade: 2 });

        const asc = await list(`?courseId=${courseId}&sortBy=grade&sortDir=asc`);
        expect(asc.status).toBe(200);
        expect(asc.body.data.items.map((question: any) => question.grade)).toEqual([1, 2, 3]);

        const desc = await list(`?courseId=${courseId}&sortBy=grade&sortDir=desc`);
        expect(desc.status).toBe(200);
        expect(desc.body.data.items.map((question: any) => question.grade)).toEqual([3, 2, 1]);
    });

    it("should sort by createdAt and updatedAt", async () => {
        const courseId = await createCourse(mainCourseName);

        const first = await createQuestion(courseId, { question: "first-" + testName });
        const second = await createQuestion(courseId, { question: "second-" + testName });
        const third = await createQuestion(courseId, { question: "third-" + testName });

        await updateQuestion(first.id, {
            createdAt: new Date("2026-01-01T00:00:00.000Z"),
            updatedAt: new Date("2026-03-01T00:00:00.000Z"),
        });
        await updateQuestion(second.id, {
            createdAt: new Date("2026-02-01T00:00:00.000Z"),
            updatedAt: new Date("2026-01-01T00:00:00.000Z"),
        });
        await updateQuestion(third.id, {
            createdAt: new Date("2026-03-01T00:00:00.000Z"),
            updatedAt: new Date("2026-02-01T00:00:00.000Z"),
        });

        const byCreatedAt = await list(
            `?courseId=${courseId}&sortBy=createdAt&sortDir=asc`,
        );
        expect(byCreatedAt.status).toBe(200);
        expect(byCreatedAt.body.data.items.map((question: any) => question.id)).toEqual([
            first.id,
            second.id,
            third.id,
        ]);

        const byUpdatedAt = await list(
            `?courseId=${courseId}&sortBy=updatedAt&sortDir=desc`,
        );
        expect(byUpdatedAt.status).toBe(200);
        expect(byUpdatedAt.body.data.items.map((question: any) => question.id)).toEqual([
            first.id,
            third.id,
            second.id,
        ]);
    });

    it("should exclude soft-deleted questions", async () => {
        const courseId = await createCourse(mainCourseName);

        const kept = await createQuestion(courseId, { question: "kept-" + testName });
        const removed = await createQuestion(courseId, { question: "removed-" + testName });

        const deleteRes = await request(app)
            .post("/question/delete")
            .send({ data: { publicId: removed.publicId } });
        expect(deleteRes.status).toBe(200);

        const res = await list(`?courseId=${courseId}`);
        expect(res.status).toBe(200);
        expect(res.body.data.total).toBe(1);
        expect(res.body.data.items.map((question: any) => question.id)).toEqual([kept.id]);
    });

    it("should fall back safely on invalid pagination/sort params", async () => {
        const courseId = await createCourse(mainCourseName);
        await createQuestion(courseId, { question: "fallback-1-" + testName });
        await createQuestion(courseId, { question: "fallback-2-" + testName });

        const res = await list(
            `?courseId=${courseId}&page=0&pageSize=999&sortBy=unknown&sortDir=unknown`,
        );
        expect(res.status).toBe(200);
        expect(res.body.data.page).toBe(1);
        expect(res.body.data.pageSize).toBe(100);
        expect(res.body.data.items).toHaveLength(2);
        expect(res.body.data.total).toBe(2);
        expect(res.body.data.totalPages).toBe(1);
    });

    it("should return an empty page beyond the last page", async () => {
        const courseId = await createCourse(mainCourseName);
        await createQuestion(courseId, { question: "beyond-" + testName });

        const res = await list(`?courseId=${courseId}&page=99&pageSize=20`);
        expect(res.status).toBe(200);
        expect(res.body.data.items).toEqual([]);
        expect(res.body.data.total).toBe(1);
        expect(res.body.data.totalPages).toBe(1);
    });

    it("should reject an invalid courseId", async () => {
        const res = await list("?courseId=abc");
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Invalid courseId");
    });
});
