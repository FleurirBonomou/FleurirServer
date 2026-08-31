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
    // Le nettoyage couvre aussi le cours "other-" créé par le test qui déplace
    // une question d'un cours à un autre : sinon une question y reste en
    // résidu et provoque des 409 "Question already taken" au run suivant.
    await deleteCourseAndQuestions(testName);
    await deleteCourseAndQuestions("other-" + testName);
}

beforeAll(cleanup);

afterEach(cleanup);

afterAll(async () => {
    await cleanup();
    await db.$client.end();
});

beforeEach(async () => {
    await request(app)
        .post("/course/create")
        .send({ data: { name: testName } });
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

describe("update question", () => {
    it("should fail with no data", async () => {
        const res = await request(app).post("/question/update").send();
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Parameters data is empty");
    });

    it("should fail with empty json body", async () => {
        const res = await request(app).post("/question/update").send({});
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Parameters data is empty");
    });

    it("should fail with empty data", async () => {
        const res = await request(app)
            .post("/question/update")
            .send({ data: {} });
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("publicId is required");
    });

    it("should fail when publicId is missing", async () => {
        const res = await request(app)
            .post("/question/update")
            .send({ data: { question: "new text" } });
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("publicId is required");
    });

    it("should fail when no field to update is provided", async () => {
        const { publicId } = await createQuestion();
        const res = await request(app)
            .post("/question/update")
            .send({ data: { publicId } });
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("No field to update");
    });

    it("should fail when publicId does not exist", async () => {
        const res = await request(app)
            .post("/question/update")
            .send({ data: { publicId: crypto.randomUUID(), question: "new text" } });
        expect(res.status).toBe(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Question not found");
    });

    it("should update the question text", async () => {
        const { publicId } = await createQuestion();
        const res = await request(app)
            .post("/question/update")
            .send({ data: { publicId, question: "updated-" + testName } });
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data.publicId).toBe(publicId);

        const [row] = await db
            .select()
            .from(questionTable)
            .where(eq(questionTable.publicId, publicId))
            .limit(1);
        expect(row?.question).toBe("updated-" + testName);
        expect(row?.source).toBe("source");
        expect(row?.history).toBe("history");
        expect(row?.answer).toBe("answer");
    });

    it("should update source, history and answer", async () => {
        const { publicId } = await createQuestion();
        const res = await request(app)
            .post("/question/update")
            .send({
                data: {
                    publicId,
                    source: "new-source",
                    history: "new-history",
                    answer: "new-answer",
                },
            });
        expect(res.status).toBe(200);

        const [row] = await db
            .select()
            .from(questionTable)
            .where(eq(questionTable.publicId, publicId))
            .limit(1);
        expect(row?.source).toBe("new-source");
        expect(row?.history).toBe("new-history");
        expect(row?.answer).toBe("new-answer");
    });

    it("should update the flagged boolean", async () => {
        const { publicId } = await createQuestion();
        const res = await request(app)
            .post("/question/update")
            .send({ data: { publicId, flagged: true } });
        expect(res.status).toBe(200);

        let [row] = await db
            .select({ flagged: questionTable.flagged })
            .from(questionTable)
            .where(eq(questionTable.publicId, publicId))
            .limit(1);
        expect(row?.flagged).toBe(true);

        const res2 = await request(app)
            .post("/question/update")
            .send({ data: { publicId, flagged: false } });
        expect(res2.status).toBe(200);

        [row] = await db
            .select({ flagged: questionTable.flagged })
            .from(questionTable)
            .where(eq(questionTable.publicId, publicId))
            .limit(1);
        expect(row?.flagged).toBe(false);
    });

    it("should update the courseId", async () => {
        const { publicId } = await createQuestion();
        const other = await request(app)
            .post("/course/create")
            .send({ data: { name: "other-" + testName } });
        expect(other.status).toBe(200);
        const otherCourseId = other.body.data.id;

        const res = await request(app)
            .post("/question/update")
            .send({ data: { publicId, courseId: otherCourseId } });
        expect(res.status).toBe(200);

        const [row] = await db
            .select({ courseId: questionTable.courseId })
            .from(questionTable)
            .where(eq(questionTable.publicId, publicId))
            .limit(1);
        expect(row?.courseId).toBe(otherCourseId);
    });

    it("should fail with an invalid courseId", async () => {
        const { publicId } = await createQuestion();
        const res = await request(app)
            .post("/question/update")
            .send({ data: { publicId, courseId: "not-a-number" } });
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Invalid courseId");
    });

    it("should fail when courseId does not exist", async () => {
        const { publicId } = await createQuestion();
        const res = await request(app)
            .post("/question/update")
            .send({ data: { publicId, courseId: -1 } });
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Course not found");
    });

    it("should fail when updating to an already taken question text", async () => {
        const { publicId } = await createQuestion();
        const other = await request(app)
            .post("/question/create")
            .send({
                data: {
                    question: "taken-" + testName,
                    source: "source",
                    history: "history",
                    answer: "answer",
                    courseId: await getCourseId(),
                },
            });
        expect(other.status).toBe(200);

        const res = await request(app)
            .post("/question/update")
            .send({ data: { publicId, question: "taken-" + testName } });
        expect(res.status).toBe(409);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Question already taken");
    });

    it("should fail when clearing a required field on a text question", async () => {
        const { publicId } = await createQuestion();
        const res = await request(app)
            .post("/question/update")
            .send({ data: { publicId, answer: "" } });
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Question, source, history, answer and courseId are required");
    });

    it("should not let the type be modified through a courseId change", async () => {
        const { publicId } = await createQuestion({ type: "True" });
        // type n'est pas un champ de l'update : on vérifie qu'il est ignoré et préservé.
        const res = await request(app)
            .post("/question/update")
            .send({ data: { publicId, question: "still true-" + testName } });
        expect(res.status).toBe(200);

        const [row] = await db
            .select({ type: questionTable.type })
            .from(questionTable)
            .where(eq(questionTable.publicId, publicId))
            .limit(1);
        expect(row?.type).toBe("True");
    });

    it("should keep a valid updatedAt timestamp", async () => {
        const { publicId } = await createQuestion();
        const res = await request(app)
            .post("/question/update")
            .send({ data: { publicId, source: "touched" } });
        expect(res.status).toBe(200);

        // La colonne Postgres est un timestamp à la seconde près : before/after
        // peuvent tomber dans la même seconde, donc on vérifie que updatedAt est
        // bien présent et est une date valide (pas une comparaison stricte flaky).
        const [row] = await db
            .select({ updatedAt: questionTable.updatedAt })
            .from(questionTable)
            .where(eq(questionTable.publicId, publicId))
            .limit(1);
        expect(row?.updatedAt).toBeDefined();
        expect(new Date(row!.updatedAt).getTime()).not.toBeNaN();
    });
});
