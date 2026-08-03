import { afterAll, afterEach, beforeAll, describe, it, expect } from "vitest";
import { db } from "../../db/connection";
import request from "supertest";
import { app } from "../..";
import { courseTable } from "../../db/schema/course";
import { questionTable } from "../../db/schema/question";
import { eq } from "drizzle-orm";

const testName = __filename;

async function cleanup() {
    const courses = await db
        .select({ id: courseTable.id })
        .from(courseTable)
        .where(eq(courseTable.name, testName));

    for (const course of courses) {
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

describe("delete course", () => {
    it ("should fail with empty json file", async () => {
        const res = await request(app)
            .delete("/course/delete")
            .send({});
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Parameters data is empty");
    })
    it ("should fail with no parameters", async () => {
        const res = await request(app)
            .delete("/course/delete")
            .send();
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Parameters data is empty");
    })
    it ("should fail with empty data", async () => {
        const res = await request(app)
            .delete("/course/delete")
            .send({ data: {} });
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Course id is required");
    })
    it ("should fail when course does not exist", async () => {
        const res = await request(app)
            .delete("/course/delete")
            .send({ data: { id: 999999 } });
        expect(res.status).toBe(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Course not found");
    })
    it ("should succeed", async () => {
        const res1 = await request(app)
            .post("/course/create")
            .send({ data: { name: testName } });
        expect(res1.status).toBe(200);

        const res2 = await request(app)
            .delete("/course/delete")
            .send({ data: { id: res1.body.data.id } });
        expect(res2.status).toBe(200);
        expect(res2.body.ok).toBe(true);
        expect(res2.body.message).toBe("Course deleted");
    })
    it ("should fail when course has questions", async () => {
        const res1 = await request(app)
            .post("/course/create")
            .send({ data: { name: testName } });
        expect(res1.status).toBe(200);

        const res2 = await request(app)
            .post("/question/create")
            .send({
                data: {
                    question: "question-" + testName,
                    history: "history",
                    source: "source",
                    answer: "answer",
                    courseId: res1.body.data.id
                }
            });
        expect(res2.status).toBe(200);

        const res3 = await request(app)
            .delete("/course/delete")
            .send({ data: { id: res1.body.data.id } });
        expect(res3.status).toBe(409);
        expect(res3.body.ok).toBe(false);
        expect(res3.body.message).toBe("Course has questions, cannot delete");
    })
})
