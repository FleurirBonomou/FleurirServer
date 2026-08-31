import { afterAll, describe , it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { db } from "../../db/connection";
import request from "supertest";
import { app } from "../..";
import { courseTable } from "../../db/schema/course";
import { eq } from "drizzle-orm";
import { questionTable } from "../../db/schema/question";

const testName = __filename;

async function cleanup() {
    const [course] = await db
        .select({ id: courseTable.id })
        .from(courseTable)
        .where(eq(courseTable.name, testName));

    if (course) {
        await db.delete(questionTable).where(eq(questionTable.courseId, course.id));
        await db.delete(courseTable).where(eq(courseTable.id, course.id));
    }
}

beforeAll(cleanup)

afterEach(cleanup)

afterAll(async () => {
    await cleanup()
    await db.$client.end()
});

beforeEach(async () => {
    await request(app)
        .post("/course/create")
        .send({data:{name: __filename}})
})

describe("create question", () => {
    it ("should fail with no data", async () => {
        const res = await request(app)
            .post("/question/create")
            .send();
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Parameters data is empty");
    })
    it ("should fail with empty json file", async () => {
        const res = await request(app)
            .post("/question/create")
            .send({});
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Parameters data is empty");
    })
    it ("should fail with empty empty data", async () => {
        const res = await request(app)
            .post("/question/create")
            .send({
                data:{}
            });
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Question, source, history, answer and courseId are required");
    })
    describe ("should fail with missing parameters",  () => {
        it ("should fail with missing question", async () => {
            const [course] = await db
                .select({id: courseTable.id})
                .from(courseTable)
                .where(eq(courseTable.name, __filename))
                .limit(1);
            const res = await request(app)
                .post("/question/create")
                .send({
                    data: {
                        history: "history",
                        source: "source",
                        answer: "answer",
                        courseId: course?.id
                    }
                });
            expect(res.status).toBe(400);
            expect(res.body.ok).toBe(false);
            expect(res.body.message).toBe("Question, source, history, answer and courseId are required");
        })

        it ("should fail with missing source", async () => {
            const [course] = await db
                .select({id: courseTable.id})
                .from(courseTable)
                .where(eq(courseTable.name, __filename))
                .limit(1);
            const res = await request(app)
                .post("/question/create")
                .send({
                    data: {
                        history: "history",
                        question: "question",
                        answer: "answer",
                        courseId: course?.id
 
                    }
                });
            expect(res.status).toBe(400);
            expect(res.body.ok).toBe(false);
            expect(res.body.message).toBe("Question, source, history, answer and courseId are required");
        })

        it ("should fail with missing history", async () => {
            const [course] = await db
                .select({id: courseTable.id})
                .from(courseTable)
                .where(eq(courseTable.name, __filename))
                .limit(1);
            const res = await request(app)
                .post("/question/create")
                .send({
                    data: {
                        question: "question",
                        source: "source",
                        answer: "answer",
                        courseId: course?.id
                    }
                });
            expect(res.status).toBe(400);
            expect(res.body.ok).toBe(false);
            expect(res.body.message).toBe("Question, source, history, answer and courseId are required");
        })

        it ("should fail with missing answer", async () => {
            const [course] = await db
                .select({id: courseTable.id})
                .from(courseTable)
                .where(eq(courseTable.name, __filename))
                .limit(1);
            const res = await request(app)
                .post("/question/create")
                .send({
                    data: {
                        history: "history",
                        source: "source",
                        question: "question",
                        courseId: course?.id
                    }
                });
            expect(res.status).toBe(400);
            expect(res.body.ok).toBe(false);
            expect(res.body.message).toBe("Question, source, history, answer and courseId are required");
        })

        it ("should fail with missing courseId", async () => {
            const res = await request(app)
                .post("/question/create")
                .send({
                    data: {
                        history: "history",
                        source: "source",
                        answer: "answer",
                        question: "question"
                    }
            
                });
            expect(res.status).toBe(400);
            expect(res.body.ok).toBe(false);
            expect(res.body.message).toBe("Question, source, history, answer and courseId are required");
        })
    })

    it ("should fail with invalid courseId", async () => {
        // -1 n'est jamais un id de cours valide (identity part de 1) : contrairement
        // à course.id + 1, il ne peut pas être pris par un autre test qui tourne en parallèle.
        const res = await request(app)
            .post("/question/create")
            .send({
                data: {
                    question: "invalid-course-" + testName,
                    history: "history",
                    source: "source",
                    answer: "answer",
                    courseId: -1,
                }
            });
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Course not found");
    })

    it ("should fail due to already existing question", async () => {
        const [course] = await db
            .select({id: courseTable.id})
            .from(courseTable)
            .where(eq(courseTable.name, __filename))
            .limit(1);
        const res1 = await request(app)
            .post("/question/create")
            .send({
                data: {
                    question: "existing-" + testName,
                    history: "history",
                    source: "source",
                    answer: "answer",
                    courseId: course?.id
                }
            });
        expect(res1.status).toBe(200);
        const res2 = await request(app)
            .post("/question/create")
            .send({
                data: {
                    question: "existing-" + testName,
                    history: "history",
                    source: "source",
                    answer: "answer",
                    courseId: course?.id
                }
            });
        expect(res2.status).toBe(409);
        expect(res2.body.ok).toBe(false);
        expect(res2.body.message).toBe("Question already taken");
    })

    describe("create question with type", () => {
        it("should store the provided type", async () => {
            const [course] = await db
                .select({id: courseTable.id})
                .from(courseTable)
                .where(eq(courseTable.name, __filename))
                .limit(1);
            const res = await request(app)
                .post("/question/create")
                .send({
                    data: {
                        question: "question with type",
                        history: "history",
                        source: "source",
                        answer: "True",
                        type: "True",
                        courseId: course?.id
                    }
                });
            expect(res.status).toBe(200);
            const [question] = await db
                .select({ type: questionTable.type })
                .from(questionTable)
                .where(eq(questionTable.question, "question with type"))
                .limit(1);
            expect(question?.type).toBe("True");
        })

        it("should default to Text when type is missing", async () => {
            const [course] = await db
                .select({id: courseTable.id})
                .from(courseTable)
                .where(eq(courseTable.name, __filename))
                .limit(1);
            const res = await request(app)
                .post("/question/create")
                .send({
                    data: {
                        question: "question without type",
                        history: "history",
                        source: "source",
                        answer: "answer",
                        courseId: course?.id
                    }
                });
            expect(res.status).toBe(200);
            const [question] = await db
                .select({ type: questionTable.type })
                .from(questionTable)
                .where(eq(questionTable.question, "question without type"))
                .limit(1);
            expect(question?.type).toBe("Text");
        })

        it("should save a True/False question without answer and history", async () => {
            const [course] = await db
                .select({id: courseTable.id})
                .from(courseTable)
                .where(eq(courseTable.name, __filename))
                .limit(1);
            const res = await request(app)
                .post("/question/create")
                .send({
                    data: {
                        question: "is the sky blue?",
                        source: "source",
                        type: "True",
                        courseId: course?.id
                    }
                });
            expect(res.status).toBe(200);
            const [question] = await db
                .select({ type: questionTable.type, answer: questionTable.answer })
                .from(questionTable)
                .where(eq(questionTable.question, "is the sky blue?"))
                .limit(1);
            expect(question?.type).toBe("True");
            expect(question?.answer).toBe("");
        })

        it("should generate a publicId when none is provided", async () => {
            const [course] = await db
                .select({id: courseTable.id})
                .from(courseTable)
                .where(eq(courseTable.name, __filename))
                .limit(1);
            const res = await request(app)
                .post("/question/create")
                .send({
                    data: {
                        question: "question without publicId",
                        history: "history",
                        source: "source",
                        answer: "answer",
                        courseId: course?.id
                    }
                });
            expect(res.status).toBe(200);
            const [question] = await db
                .select({ publicId: questionTable.publicId })
                .from(questionTable)
                .where(eq(questionTable.question, "question without publicId"))
                .limit(1);
            expect(question?.publicId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
        })

        it("should store the provided publicId", async () => {
            const [course] = await db
                .select({id: courseTable.id})
                .from(courseTable)
                .where(eq(courseTable.name, __filename))
                .limit(1);
            const providedPublicId = crypto.randomUUID();
            const res = await request(app)
                .post("/question/create")
                .send({
                    data: {
                        question: "question with provided publicId",
                        history: "history",
                        source: "source",
                        answer: "answer",
                        courseId: course?.id,
                        publicId: providedPublicId
                    }
                });
            expect(res.status).toBe(200);
            const [question] = await db
                .select({ publicId: questionTable.publicId })
                .from(questionTable)
                .where(eq(questionTable.question, "question with provided publicId"))
                .limit(1);
            expect(question?.publicId).toBe(providedPublicId);
        })

        it("should fail with an invalid type", async () => {
            const [course] = await db
                .select({id: courseTable.id})
                .from(courseTable)
                .where(eq(courseTable.name, __filename))
                .limit(1);
            const res = await request(app)
                .post("/question/create")
                .send({
                    data: {
                        question: "question with bad type",
                        history: "history",
                        source: "source",
                        answer: "answer",
                        type: "Essay",
                        courseId: course?.id
                    }
                });
            expect(res.status).toBe(400);
            expect(res.body.ok).toBe(false);
            expect(res.body.message).toBe("Invalid question type");
        })
    })
})