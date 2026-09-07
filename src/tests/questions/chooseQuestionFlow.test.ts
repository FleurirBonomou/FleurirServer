import { afterAll, beforeAll, afterEach, describe, it, expect } from "vitest";
import { db } from "../../db/connection";
import request from "supertest";
import { app } from "../..";
import { courseTable } from "../../db/schema/course";
import { questionTable } from "../../db/schema/question";
import { answerEventTable } from "../../db/schema/answerEvent";
import { eq, inArray } from "drizzle-orm";

const testName = __filename;

async function cleanup() {
    const [course] = await db
        .select({ id: courseTable.id })
        .from(courseTable)
        .where(eq(courseTable.name, testName));

    if (course) {
        const questionIds = await db
            .select({ id: questionTable.id })
            .from(questionTable)
            .where(eq(questionTable.courseId, course.id));
        const ids = questionIds.map((q) => q.id);
        if (ids.length > 0) {
            await db.delete(answerEventTable).where(inArray(answerEventTable.questionId, ids));
        }
        await db.delete(questionTable).where(eq(questionTable.courseId, course.id));
        await db.delete(courseTable).where(eq(courseTable.id, course.id));
    }
}

beforeAll(cleanup);

afterEach(cleanup);

afterAll(async () => {
    await cleanup();
    await db.$client.end();
});

describe("question selection flow", () => {
    it("returns data null when no question matches the course", async () => {
        const res = await request(app).get("/question/next?courseId=0");
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data.question).toBeNull();
        expect(res.body.data.stats).toEqual({
            answeredCount: expect.any(Number),
            correctCount: expect.any(Number),
            dailyQuestionGoal: expect.any(Number),
        });
    });

    it("picks a question, records the answer, then moves to another one", async () => {
        const created = await request(app)
            .post("/course/create")
            .send({ data: { name: testName } });
        expect(created.status).toBe(200);
        const courseId = created.body.data.id;

        for (let i = 0; i < 2; i++) {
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

        // 1) tirage : renvoie une des deux questions
        const next1 = await request(app).get("/question/next?courseId=" + courseId);
        expect(next1.status).toBe(200);
        expect(next1.body.data.question).toBeDefined();
        const firstId = next1.body.data.question.id;

        // 2) enregistrement de la réponse : grade 0 → 1, compteur à 1
        const ans = await request(app)
            .post("/question/answer")
            .send({ data: { questionId: firstId, correct: true } });
        expect(ans.status).toBe(200);
        expect(ans.body.data).toEqual({ id: firstId, grade: 1, askCount: 1 });

        const [stored] = await db
            .select({
                grade: questionTable.grade,
                askCount: questionTable.askCount,
                lastCorrect: questionTable.lastCorrect,
                lastAskedAt: questionTable.lastAskedAt,
            })
            .from(questionTable)
            .where(eq(questionTable.id, firstId));
        expect(stored?.grade).toBe(1);
        expect(stored?.askCount).toBe(1);
        expect(stored?.lastCorrect).toBe(true);
        expect(stored?.lastAskedAt).not.toBeNull();

        // 3) la question répondue (grade 1, jamais très ancienne) passe derrière
        //    la question jamais posée, beaucoup plus lourde dans le tirage
        const next2 = await request(app).get("/question/next?courseId=" + courseId);
        expect(next2.status).toBe(200);
        expect(next2.body.data.question).toBeDefined();
        expect(next2.body.data.question.id).not.toBe(firstId);
    });

    it("keeps a fresh question at grade 0 on a wrong answer (floor)", async () => {
        const created = await request(app)
            .post("/course/create")
            .send({ data: { name: testName } });
        const courseId = created.body.data.id;

        const q = await request(app).post("/question/create").send({
            data: {
                question: "wrong-" + testName,
                source: "source",
                history: "history",
                answer: "answer",
                courseId,
            },
        });
        expect(q.status).toBe(200);

        const next = await request(app).get("/question/next?courseId=" + courseId);
        const id = next.body.data.question.id;

        const ans = await request(app)
            .post("/question/answer")
            .send({ data: { questionId: id, correct: false } });
        expect(ans.status).toBe(200);
        expect(ans.body.data.grade).toBe(0);
    });

    it("validates the answer payload", async () => {
        const missing = await request(app).post("/question/answer").send({});
        expect(missing.status).toBe(400);

        const badId = await request(app)
            .post("/question/answer")
            .send({ data: { questionId: "abc", correct: true } });
        expect(badId.status).toBe(400);

        const badCorrect = await request(app)
            .post("/question/answer")
            .send({ data: { questionId: 1, correct: "yes" } });
        expect(badCorrect.status).toBe(400);

        const notFound = await request(app)
            .post("/question/answer")
            .send({ data: { questionId: -1, correct: true } });
        expect(notFound.status).toBe(404);
    });
});
