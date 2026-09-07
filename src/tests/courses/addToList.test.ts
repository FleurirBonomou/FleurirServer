import { afterAll, beforeAll, describe, it, expect } from "vitest";
import { db } from "../../db/connection";
import request from "supertest";
import { app } from "../..";
import { courseTable } from "../../db/schema/course";
import { eq } from "drizzle-orm";

const testName = __filename;

let courseId: number;

beforeAll(async () => {
    const [course] = await db
        .insert(courseTable)
        .values({ name: testName })
        .returning({ id: courseTable.id });
    if (course?.id === undefined) {
        throw new Error("Failed to create test course");
    }
    courseId = course.id;
});

afterAll(async () => {
    await db.delete(courseTable).where(eq(courseTable.name, testName));
    await db.$client.end();
});

describe("add course to list", () => {
    it("should fail with empty json body", async () => {
        const res = await request(app)
            .post("/course/addToList")
            .send({});
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Parameters data is empty");
    });

    it("should fail with empty data object", async () => {
        const res = await request(app)
            .post("/course/addToList")
            .send({ data: {} });
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Id is required");
    });

    it("should return 404 when the course does not exist", async () => {
        const res = await request(app)
            .post("/course/addToList")
            .send({ data: { id: 999999 } });
        expect(res.status).toBe(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Course not found");
    });

    it("should toggle onList from false to true", async () => {
        const res = await request(app)
            .post("/course/addToList")
            .send({ data: { id: courseId } });
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data.id).toBe(courseId);

        const [course] = await db
            .select({ onList: courseTable.onList })
            .from(courseTable)
            .where(eq(courseTable.id, courseId));
        expect(course?.onList).toBe(true);
    });

    it("should toggle onList back from true to false", async () => {
        const res = await request(app)
            .post("/course/addToList")
            .send({ data: { id: courseId } });
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);

        const [course] = await db
            .select({ onList: courseTable.onList })
            .from(courseTable)
            .where(eq(courseTable.id, courseId));
        expect(course?.onList).toBe(false);
    });

    it("should work with the id passed as a string", async () => {
        const res = await request(app)
            .post("/course/addToList")
            .send({ data: { id: String(courseId) } });
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
    });
});
