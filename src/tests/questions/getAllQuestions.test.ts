import { afterAll, afterEach, beforeAll, describe, it, expect } from "vitest";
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
    await deleteCourseAndQuestions("other-" + testName);
}

beforeAll(cleanup);

afterEach(cleanup);

afterAll(async () => {
    await cleanup();
    await db.$client.end();
});

describe("get all questions", () => {
    it("should return an empty array when no question exists", async () => {
        const res = await request(app).get("/question/all");
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(Array.isArray(res.body.data)).toBe(true);
        const mine = res.body.data.filter((q: any) => q.question?.includes(testName));
        expect(mine).toEqual([]);
    });

    it("should return all questions for a course", async () => {
        const course = await request(app)
            .post("/course/create")
            .send({ data: { name: testName } });
        expect(course.status).toBe(200);
        const courseId = course.body.data.id;

        for (let i = 0; i < 3; i++) {
            const q = await request(app).post("/question/create").send({
                data: {
                    question: "q" + i + "-" + testName,
                    source: "source",
                    history: "history",
                    answer: "answer",
                    courseId,
                },
            });
            expect(q.status).toBe(200);
        }

        const res = await request(app).get("/question/all?courseId=" + courseId);
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toHaveLength(3);

        const names = res.body.data.map((q: any) => q.question).sort();
        expect(names).toEqual([
            "q0-" + testName,
            "q1-" + testName,
            "q2-" + testName,
        ]);
    });

    it("should return complete question fields for offline mirror", async () => {
        const course = await request(app)
            .post("/course/create")
            .send({ data: { name: testName } });
        expect(course.status).toBe(200);
        const courseId = course.body.data.id;

        const q = await request(app).post("/question/create").send({
            data: {
                question: "mirror-" + testName,
                source: "src",
                history: "hist",
                answer: "ans",
                courseId,
            },
        });
        expect(q.status).toBe(200);

        const res = await request(app).get("/question/all?courseId=" + courseId);
        expect(res.status).toBe(200);
        expect(res.body.data).toHaveLength(1);

        const row = res.body.data[0];
        expect(row.id).toBeDefined();
        expect(row.publicId).toBeDefined();
        expect(typeof row.publicId).toBe("string");
        expect(row.publicId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
        expect(row.question).toBe("mirror-" + testName);
        expect(row.source).toBe("src");
        expect(row.history).toBe("hist");
        expect(row.answer).toBe("ans");
        expect(row.courseId).toBe(courseId);
        expect(typeof row.grade).toBe("number");
        expect(typeof row.type).toBe("string");
    });

    it("should return an empty array for a non-existent courseId", async () => {
        const res = await request(app).get("/question/all?courseId=0");
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toEqual([]);
    });

    it("should not mix questions from different courses", async () => {
        const course = await request(app)
            .post("/course/create")
            .send({ data: { name: testName } });
        expect(course.status).toBe(200);
        const courseId = course.body.data.id;

        const other = await request(app)
            .post("/course/create")
            .send({ data: { name: "other-" + testName } });
        expect(other.status).toBe(200);
        const otherId = other.body.data.id;

        await request(app).post("/question/create").send({
            data: {
                question: "mine-" + testName,
                source: "s",
                history: "h",
                answer: "a",
                courseId,
            },
        });
        await request(app).post("/question/create").send({
            data: {
                question: "theirs-" + testName,
                source: "s",
                history: "h",
                answer: "a",
                courseId: otherId,
            },
        });

        const res = await request(app).get("/question/all?courseId=" + courseId);
        expect(res.status).toBe(200);
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0].question).toBe("mine-" + testName);
    });
});
