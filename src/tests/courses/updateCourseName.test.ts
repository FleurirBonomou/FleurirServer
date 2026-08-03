import { afterAll, afterEach, beforeAll, describe, it, expect } from "vitest";
import { db } from "../../db/connection";
import request from "supertest";
import { app } from "../..";
import { courseTable } from "../../db/schema/course";
import { eq } from "drizzle-orm";

const testName = __filename;

beforeAll(async () => {
    await db.delete(courseTable).where(eq(courseTable.name, testName))
    await db.delete(courseTable).where(eq(courseTable.name, "new-"+testName))
    await db.delete(courseTable).where(eq(courseTable.name, "other-"+testName))
})

afterEach(async () => {
    await db.delete(courseTable).where(eq(courseTable.name, testName))
    await db.delete(courseTable).where(eq(courseTable.name, "new-"+testName))
    await db.delete(courseTable).where(eq(courseTable.name, "other-"+testName))
})

afterAll(async () => {
    await db.$client.end()
});

describe("update course", () => {
    it ("should fail with empty json file", async () => {
        const res = await request(app)
            .patch("/course/updateName")
            .send({});
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Parameters data is empty");
    })
    it ("should fail with no parameters", async () => {
        const res = await request(app)
            .patch("/course/updateName")
            .send();
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Parameters data is empty");
    })
    it ("should fail with no parameters", async () => {
        const res = await request(app)
            .patch("/course/updateName")
            .send({data: {}});
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Course new and last names are required");
    })
    it ("should succeeded", async () => {
        const res1 = await request(app)
            .post("/course/create")
            .send({data: {name: __filename}});
        expect(res1.status).toBe(200);
        expect(res1.body.ok).toBe(true);
        expect(res1.body.message).toBe("Course created");

        const res2 = await request(app)
            .patch("/course/updateName")
            .send({data: {lastName: __filename, newName: "new-"+__filename}});
        expect(res2.status).toBe(200);
        expect(res2.body.ok).toBe(true);
        expect(res2.body.message).toBe("Course updated");
    })
    it ('should fail when course does not exist', async () => {
        const res = await request(app)
            .patch("/course/updateName")
            .send({data: {lastName: "nonexistent-course-"+__filename, newName:"whatever"}})
        expect(res.status).toBe(404)
        expect(res.body.ok).toBe(false)
        expect(res.body.message).toBe("Course not found")
    })
    it ('should fail when newName already exists', async () => {
        const res1 = await request(app)
            .post("/course/create")
            .send({data: {name: __filename}});
        expect(res1.status).toBe(200);
        expect(res1.body.ok).toBe(true);
        expect(res1.body.message).toBe("Course created");
                
        const res2 = await request(app)
            .post("/course/create")
            .send({data: {name: "other-"+__filename}});
        expect(res2.status).toBe(200);
        expect(res2.body.ok).toBe(true);
        expect(res2.body.message).toBe("Course created");

        const res3 = await request(app)
            .patch("/course/updateName")
            .send({data: {lastName: __filename, newName: "other-"+__filename}})
        expect(res3.status).toBe(409);
        expect(res3.body.ok).toBe(false);
        expect(res3.body.message).toBe("Course name already taken");
    })
})