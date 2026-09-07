import { afterAll, afterEach, beforeAll, describe, it, expect } from "vitest";
import { db } from "../../db/connection";
import request from "supertest";
import { app } from "../..";
import { courseTable } from "../../db/schema/course";
import { eq } from "drizzle-orm";
import { questionTable } from "../../db/schema/question";

const testName = __filename;

// Forme renvoyée par /course/get : res.body.data est non typé (any), on le fige ici.
interface CourseResponse {
    id: number;
    name: string;
    questionCount: number;
    lastQuestionDate: string | null;
}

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

beforeAll(cleanup)

afterEach(cleanup)

afterAll(async () => {
    await db.$client.end()
});

describe("get courses", () => {
    it("should return 200 with no leftover test courses", async () => {
        const res = await request(app).get("/course/get");

        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        const testCourses = res.body.data.filter((c: CourseResponse) => c.name === testName);
        expect(testCourses).toEqual([]);
    })
    it("should return all existing courses", async () => {
        const res1 = await request(app).post("/course/create").send({data: {name: testName} });
        expect(res1.status).toBe(200)

        const res2 = await request(app).post("/course/create").send({data: {name: "other-"+testName} });
        expect(res2.status).toBe(200)

        const res = await request(app).get("/course/get");
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);

        const myCourses = res.body.data.filter(
            (c: CourseResponse) => c.name === testName || c.name === "other-" + testName
        );
        expect(myCourses).toHaveLength(2);
    })
    it("should return question count 0 for a course without question", async () => {
        const res1 = await request(app).post("/course/create").send({data: {name: testName} });
        expect(res1.status).toBe(200)

        const res2 = await request(app).get("/course/get");
        expect(res2.status).toBe(200);

        const course = res2.body.data.find((c: CourseResponse) => c.name === testName);
        expect(course).toBeDefined();
        expect(course.questionCount).toBe(0);
        expect(course.lastQuestionDate).toBeNull();
    })
    it("should count the question of a course", async () => {
        const res1 = await request(app).post("/course/create").send({data: {name: testName} });
        expect(res1.status).toBe(200)

        const courseId = res1.body.data.id

        for (let i = 0; i < 3; i++) {
            const qres = await request(app).post("/question/create").send({
                data: {
                    question: "question-" + i + "-" + testName,
                    source: "source",
                    history: "history",
                    answer: "answer",
                    courseId
                }
            });
            expect(qres.status).toBe(200);
        }

        const res2 = await request(app).get("/course/get");
        expect(res2.status).toBe(200);

        const course = res2.body.data.find((c: CourseResponse) => c.name === testName);
        expect(course.questionCount).toBe(3);
    })
    it("should return the date of last added question", async () => {
        const res1 = await request(app).post("/course/create").send({data: {name: testName} });
        expect(res1.status).toBe(200)

        const courseId = res1.body.data.id

        for (let i = 0; i < 3; i++) {
            const qres = await request(app).post("/question/create").send({
                data: {
                    question: "question-" + i + "-" + testName,
                    source: "source",
                    history: "history",
                    answer: "answer",
                    courseId
                }
            });
            expect(qres.status).toBe(200);
        }

        const res2 = await request(app).get("/course/get");
        expect(res2.status).toBe(200);

        const course = res2.body.data.find((c: CourseResponse) => c.name === testName);
        expect(course.questionCount).toBe(3);

        const [last] = await db
            .select({ createdAt: questionTable.createdAt})
            .from(questionTable)
            .where(eq(questionTable.question, "question-" + 2 + "-" + testName))
        expect(course.lastQuestionDate).toBe(new Date(last!.createdAt).toISOString());
    })
    it("should not mixed counts between courses", async () => {
        const a = await request(app).post("/course/create").send({data: {name: testName} });
        expect(a.status).toBe(200)
        const b = await request(app).post("/course/create").send({data: {name: "other-" + testName} });
        expect(b.status).toBe(200)

        const idA = a.body.data.id
        const idB = b.body.data.id

        for (let i = 0; i < 2; i++) {
            const qres = await request(app).post("/question/create").send({
                data: {
                    question: "question-" + i + "-" + testName,
                    source: "source",
                    history: "history",
                    answer: "answer",
                    courseId: idA
                }
            });
            expect(qres.status).toBe(200);
        }

                for (let i = 0; i < 5; i++) {
            const qres = await request(app).post("/question/create").send({
                data: {
                    question: "question-" + i + "-other" + testName,
                    source: "source",
                    history: "history",
                    answer: "answer",
                    courseId: idB
                }
            });
            expect(qres.status).toBe(200);
        }

        const res = await request(app).get("/course/get");
        expect(res.status).toBe(200);

        const courseA = res.body.data.find((c: CourseResponse) => c.id === idA )
        const courseB = res.body.data.find((c: CourseResponse) => c.id === idB )

        expect(courseA.questionCount).toBe(2)
        expect(courseB.questionCount).toBe(5)
    })
    it("should return a consistent response shape", async () => {
        const created = await request(app).post("/course/create").send({data: {name: testName} });
        expect(created.status).toBe(200)
 
        const res = await request(app).get("/course/get");
        expect(res.status).toBe(200);

        expect(Array.isArray(res.body.data)).toBe(true);
        const course = res.body.data.find((c: CourseResponse) => c.name === testName )
        expect(course).toBeDefined();

        const keys = Object.keys(course).sort();
        expect(keys).toEqual(['id', 'inList', 'lastQuestionDate', 'name', 'questionCount'])
    })
})