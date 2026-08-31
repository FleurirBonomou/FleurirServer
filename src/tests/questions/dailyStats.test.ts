import { afterAll, afterEach, beforeAll, describe, it, expect } from "vitest";
import request from "supertest";
import { db } from "../../db/connection";
import { app } from "../..";
import { courseTable } from "../../db/schema/course";
import { questionTable } from "../../db/schema/question";
import { answerEventTable } from "../../db/schema/answerEvent";
import { dailyAnswerTable, localDay } from "../../db/schema/date";
import { eq, inArray } from "drizzle-orm";

const testName = __filename;

async function readToday() {
    const [row] = await db
        .select({ answeredCount: dailyAnswerTable.answeredCount, correctCount: dailyAnswerTable.correctCount })
        .from(dailyAnswerTable)
        .where(eq(dailyAnswerTable.day, localDay()));
    return { answeredCount: row?.answeredCount ?? 0, correctCount: row?.correctCount ?? 0 };
}

async function cleanup() {
    // Les autres suites répondent aussi à des questions : la ligne du jour est
    // partagée. On la supprime pour que le test reparte d'un état connu.
    await db.delete(dailyAnswerTable).where(eq(dailyAnswerTable.day, localDay()));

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

describe("daily answer stats", () => {
    it("increments answered and correct counters for the day", async () => {
        const created = await request(app)
            .post("/course/create")
            .send({ data: { name: testName } });
        expect(created.status).toBe(200);
        const courseId = created.body.data.id;

        await request(app).post("/question/create").send({
            data: {
                question: "stats-" + testName,
                source: "source",
                history: "history",
                answer: "answer",
                courseId,
            },
        });
        const next = await request(app).get("/question/next?courseId=" + courseId);
        const questionId = next.body.data.question.id;

        // D'autres suites peuvent répondre en parallèle : on vérifie les
        // incréments apportés par nos propres réponses, pas des valeurs absolues.
        const before = await readToday();

        const good = await request(app)
            .post("/question/answer")
            .send({ data: { questionId, correct: true } });
        expect(good.status).toBe(200);

        const afterGood = await readToday();
        expect(afterGood.answeredCount).toBeGreaterThanOrEqual(before.answeredCount + 1);
        expect(afterGood.correctCount).toBeGreaterThanOrEqual(before.correctCount + 1);

        const bad = await request(app)
            .post("/question/answer")
            .send({ data: { questionId, correct: false } });
        expect(bad.status).toBe(200);

        const afterBad = await readToday();
        expect(afterBad.answeredCount).toBeGreaterThanOrEqual(before.answeredCount + 2);
        expect(afterBad.correctCount).toBeGreaterThanOrEqual(before.correctCount + 1);

        // La prochaine requête /question/next renvoie les stats du jour à jour.
        const statsNext = await request(app).get("/question/next?courseId=" + courseId);
        expect(statsNext.status).toBe(200);
        expect(statsNext.body.data.stats.answeredCount).toBeGreaterThanOrEqual(before.answeredCount + 2);
        expect(statsNext.body.data.stats.correctCount).toBeGreaterThanOrEqual(before.correctCount + 1);
    });
});
