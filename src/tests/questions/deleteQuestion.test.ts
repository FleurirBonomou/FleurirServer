import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect } from "vitest";
import { db } from "../../db/connection";
import request from "supertest";
import { app } from "../..";
import { courseTable } from "../../db/schema/course";
import { questionTable } from "../../db/schema/question";
import { eq } from "drizzle-orm";

const testName = __filename;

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
    await deleteCourseAndQuestions(testName);
}

beforeAll(cleanup);

afterEach(cleanup);

afterAll(async () => {
    await cleanup();
    await db.$client.end();
});

beforeEach(async () => {
    await request(app).post("/course/create").send({ data: { name: testName } });
});

async function getCourseId() {
    const [course] = await db
        .select({ id: courseTable.id })
        .from(courseTable)
        .where(eq(courseTable.name, testName))
        .limit(1);
    return course?.id;
}

async function createQuestion(overrides: Record<string, unknown> = {}) {
    const courseId = await getCourseId();
    const res = await request(app)
        .post("/question/create")
        .send({
            data: {
                question: "original-" + testName,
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

describe("delete question", () => {
    it("should fail with no data", async () => {
        const res = await request(app).post("/question/delete").send();
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Parameters data is empty");
    });

    it("should fail when publicId is missing", async () => {
        const res = await request(app).post("/question/delete").send({ data: {} });
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("publicId is required");
    });

    it("should soft delete an existing question", async () => {
        const { publicId } = await createQuestion();
        const res = await request(app)
            .post("/question/delete")
            .send({ data: { publicId } });
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);

        const [row] = await db
            .select({ deletedAt: questionTable.deletedAt })
            .from(questionTable)
            .where(eq(questionTable.publicId, publicId))
            .limit(1);
        expect(row?.deletedAt).not.toBeNull();
    });

    it("should be idempotent (delete twice = ok both times)", async () => {
        const { publicId } = await createQuestion();
        const res1 = await request(app)
            .post("/question/delete")
            .send({ data: { publicId } });
        expect(res1.status).toBe(200);
        expect(res1.body.ok).toBe(true);

        const res2 = await request(app)
            .post("/question/delete")
            .send({ data: { publicId } });
        expect(res2.status).toBe(200);
        expect(res2.body.ok).toBe(true);
    });

    it("should keep the original deletedAt on a second delete", async () => {
        const { publicId } = await createQuestion();
        await request(app).post("/question/delete").send({ data: { publicId } });

        const [row1] = await db
            .select({ deletedAt: questionTable.deletedAt })
            .from(questionTable)
            .where(eq(questionTable.publicId, publicId))
            .limit(1);

        // Petite attente pour espacer les timestamps, sinon un second update
        // pourrait ne pas les distinguer à la seconde près.
        await new Promise((r) => setTimeout(r, 20));

        await request(app).post("/question/delete").send({ data: { publicId } });

        const [row2] = await db
            .select({ deletedAt: questionTable.deletedAt })
            .from(questionTable)
            .where(eq(questionTable.publicId, publicId))
            .limit(1);
        expect(row2?.deletedAt?.getTime()).toBe(row1?.deletedAt?.getTime());
    });

    it("should not fail when the question does not exist", async () => {
        const res = await request(app)
            .post("/question/delete")
            .send({ data: { publicId: crypto.randomUUID() } });
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
    });
});

describe("get all questions with tombstones", () => {
    it("should exclude deleted questions from active data", async () => {
        const { publicId } = await createQuestion();
        await request(app).post("/question/delete").send({ data: { publicId } });

        const res = await request(app).get("/question/all");
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        const mine = res.body.data.filter((q: any) => q.question?.includes(testName));
        expect(mine).toEqual([]);
    });

    it("should return deleted questions in the tombstone list", async () => {
        const { publicId } = await createQuestion();
        await request(app).post("/question/delete").send({ data: { publicId } });

        const res = await request(app).get("/question/all");
        expect(res.status).toBe(200);
        const tombstones = (res.body.deleted as any[]).filter(
            (t) => t.publicId === publicId,
        );
        expect(tombstones).toHaveLength(1);
        expect(tombstones[0].deletedAt).not.toBeNull();
    });

    it("should keep active questions in data", async () => {
        const { publicId } = await createQuestion({ question: "active-" + testName });
        const res = await request(app).get("/question/all");
        expect(res.status).toBe(200);
        const mine = res.body.data.filter((q: any) => q.question?.includes(testName));
        expect(mine).toHaveLength(1);
        expect(mine[0].publicId).toBe(publicId);
    });
});
