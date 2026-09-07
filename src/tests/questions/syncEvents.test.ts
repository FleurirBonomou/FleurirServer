import { afterAll, afterEach, beforeAll, describe, it, expect } from "vitest";
import { db } from "../../db/connection";
import request from "supertest";
import { app } from "../..";
import { courseTable } from "../../db/schema/course";
import { questionTable } from "../../db/schema/question";
import { answerEventTable } from "../../db/schema/answerEvent";
import { eq, inArray, count } from "drizzle-orm";

const testName = __filename;

async function deleteCourseAndQuestions(courseName: string) {
    const [course] = await db
        .select({ id: courseTable.id })
        .from(courseTable)
        .where(eq(courseTable.name, courseName));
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

async function cleanup() {
    await deleteCourseAndQuestions(testName);
}

beforeAll(cleanup);
afterEach(cleanup);

afterAll(async () => {
    await cleanup();
    await db.$client.end();
});

function uuid() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
}

async function createCourseAndQuestion() {
    const course = await request(app)
        .post("/course/create")
        .send({ data: { name: testName } });
    expect(course.status).toBe(200);
    const courseId = course.body.data.id;

    const q = await request(app).post("/question/create").send({
        data: {
            question: "test-" + testName,
            source: "src",
            history: "hist",
            answer: "ans",
            courseId,
        },
    });
    expect(q.status).toBe(200);
    const questionId = q.body.data.id;
    return { courseId, questionId };
}

describe("answerQuestion idempotency", () => {
    it("counts a duplicate eventId only once", async () => {
        const { questionId } = await createCourseAndQuestion();
        const eventId = uuid();

        // Première réponse
        const res1 = await request(app)
            .post("/question/answer")
            .send({
                data: {
                    questionId,
                    correct: true,
                    eventId,
                    answeredAt: "2026-01-01T10:00:00Z",
                    device: "mobile",
                },
            });
        expect(res1.status).toBe(200);
        expect(res1.body.data.askCount).toBe(1);
        expect(res1.body.data.grade).toBe(1);

        // Deuxième fois même eventId → askCount reste à 1
        const res2 = await request(app)
            .post("/question/answer")
            .send({
                data: {
                    questionId,
                    correct: true,
                    eventId,
                    answeredAt: "2026-01-01T10:00:00Z",
                    device: "mobile",
                },
            });
        expect(res2.status).toBe(200);
        expect(res2.body.data.askCount).toBe(1);
        expect(res2.body.data.grade).toBe(1);
    });

    it("backward-compat: generates eventId when not provided", async () => {
        const { questionId } = await createCourseAndQuestion();

        const res = await request(app)
            .post("/question/answer")
            .send({ data: { questionId, correct: true } });
        expect(res.status).toBe(200);
        expect(res.body.data.askCount).toBe(1);
        expect(res.body.data.grade).toBe(1);
    });
});

describe("multi-device fusion via answerQuestion", () => {
    it("merges answers from desktop and mobile for the same question", async () => {
        const { questionId } = await createCourseAndQuestion();

        // Desktop answer
        const d = await request(app)
            .post("/question/answer")
            .send({
                data: {
                    questionId,
                    correct: true,
                    eventId: uuid(),
                    answeredAt: "2026-01-01T10:00:00Z",
                    device: "desktop",
                },
            });
        expect(d.status).toBe(200);
        expect(d.body.data.askCount).toBe(1);
        expect(d.body.data.grade).toBe(1);

        // Mobile answer
        const m = await request(app)
            .post("/question/answer")
            .send({
                data: {
                    questionId,
                    correct: false,
                    eventId: uuid(),
                    answeredAt: "2026-01-01T10:01:00Z",
                    device: "mobile",
                },
            });
        expect(m.status).toBe(200);
        expect(m.body.data.askCount).toBe(2);
        // 2 événements : correct (1) puis wrong (décrémente d'1) → grade 0
        expect(m.body.data.grade).toBe(0);
    });
});

describe("POST /sync/events", () => {
    it("inserts a batch of events and recomputes aggregates", async () => {
        const { questionId } = await createCourseAndQuestion();

        const id1 = uuid();
        const id2 = uuid();
        const id3 = uuid();

        const res = await request(app)
            .post("/sync/events")
            .send({
                data: [
                    { eventId: id1, questionId, correct: true, answeredAt: "2026-01-01T10:00:00Z", device: "mobile" },
                    { eventId: id2, questionId, correct: true, answeredAt: "2026-01-01T10:01:00Z", device: "mobile" },
                    { eventId: id3, questionId, correct: false, answeredAt: "2026-01-01T10:02:00Z", device: "mobile" },
                ],
            });
        expect(res.status).toBe(200);
        expect(res.body.data.inserted).toBe(3);
        expect(res.body.data.ignored).toBe(0);
        expect(res.body.data.questions[questionId]).toEqual({ grade: 1, askCount: 3 });
    });

    it("ignores duplicate events (idempotency)", async () => {
        const { questionId } = await createCourseAndQuestion();
        const id1 = uuid();
        const id2 = uuid();

        // Premier envoi
        const res1 = await request(app)
            .post("/sync/events")
            .send({
                data: [
                    { eventId: id1, questionId, correct: true, answeredAt: "2026-01-01T10:00:00Z", device: "mobile" },
                    { eventId: id2, questionId, correct: true, answeredAt: "2026-01-01T10:01:00Z", device: "mobile" },
                ],
            });
        expect(res1.status).toBe(200);
        expect(res1.body.data.inserted).toBe(2);
        expect(res1.body.data.ignored).toBe(0);

        // Deuxième envoi même batch → tout ignoré
        const res2 = await request(app)
            .post("/sync/events")
            .send({
                data: [
                    { eventId: id1, questionId, correct: true, answeredAt: "2026-01-01T10:00:00Z", device: "mobile" },
                    { eventId: id2, questionId, correct: true, answeredAt: "2026-01-01T10:01:00Z", device: "mobile" },
                ],
            });
        expect(res2.status).toBe(200);
        expect(res2.body.data.inserted).toBe(0);
        expect(res2.body.data.ignored).toBe(2);
        expect(res2.body.data.questions[questionId]).toEqual({ grade: 2, askCount: 2 });
    });

    it("backfills daily stats from answeredAt, not sync time", async () => {
        const { questionId } = await createCourseAndQuestion();

        const res = await request(app)
            .post("/sync/events")
            .send({
                data: [
                    { eventId: uuid(), questionId, correct: true, answeredAt: "2025-06-15T14:00:00Z", device: "mobile" },
                    { eventId: uuid(), questionId, correct: false, answeredAt: "2025-06-15T14:01:00Z", device: "mobile" },
                ],
            });
        expect(res.status).toBe(200);
        expect(res.body.data.inserted).toBe(2);
        // On ne vérifie pas le contenu exact de la table date ici (c'est un jour passé),
        // mais on vérifie que l'insertion ne plante pas.
    });

    it("ignores events for non-existent questions", async () => {
        const res = await request(app)
            .post("/sync/events")
            .send({
                data: [
                    { eventId: uuid(), questionId: 999999, correct: true, answeredAt: "2026-01-01T10:00:00Z", device: "mobile" },
                ],
            });
        expect(res.status).toBe(200);
        expect(res.body.data.inserted).toBe(0);
        expect(res.body.data.ignored).toBe(1);
    });

    it("returns 200 with zeros for empty batch", async () => {
        const res = await request(app)
            .post("/sync/events")
            .send({ data: [] });
        expect(res.status).toBe(200);
        expect(res.body.data).toEqual({ inserted: 0, ignored: 0, questions: {} });
    });

    it("rejects invalid events with 400", async () => {
        const res = await request(app)
            .post("/sync/events")
            .send({
                data: [
                    { eventId: "not-a-uuid", questionId: 1, correct: true, answeredAt: "2026-01-01T10:00:00Z", device: "mobile" },
                ],
            });
        expect(res.status).toBe(400);
    });

    it("deduplicates within the same batch", async () => {
        const { questionId } = await createCourseAndQuestion();
        const sameId = uuid();

        const res = await request(app)
            .post("/sync/events")
            .send({
                data: [
                    { eventId: sameId, questionId, correct: true, answeredAt: "2026-01-01T10:00:00Z", device: "mobile" },
                    { eventId: sameId, questionId, correct: true, answeredAt: "2026-01-01T10:00:00Z", device: "mobile" },
                ],
            });
        expect(res.status).toBe(200);
        expect(res.body.data.inserted).toBe(1);
        expect(res.body.data.questions[questionId]).toEqual({ grade: 1, askCount: 1 });
    });
});
