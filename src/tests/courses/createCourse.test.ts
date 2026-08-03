import { afterAll, describe , it, expect } from "vitest";
import { db } from "../../db/connection";
import request from "supertest";
import { app } from "../..";
import { courseTable } from "../../db/schema/course";
import { eq } from "drizzle-orm";

const testName = __filename;

afterAll(async () => {
    await db.delete(courseTable).where(eq(courseTable.name, testName))
    await db.$client.end()
});

describe("create course", () => {
    it ("should fail with empty json file", async () => {
        const res = await request(app)
            .post("/course/create")
            .send({});
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Parameters data is empty");
    })
    it ("should fail withno parameters", async () => {
        const res = await request(app)
            .post("/course/create")
            .send();
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Parameters data is empty");
    })
    it ("should fail withno parameters", async () => {
        const res = await request(app)
            .post("/course/create")
            .send({data: {}});
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Course name is required");
    })
    it ("should succeeded", async () => {
        const res = await request(app)
            .post("/course/create")
            .send({data: {name: __filename}});
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.message).toBe("Course created");
    })
    it ("should fail due to already existing course", async () => {
        const res = await request(app)
            .post("/course/create")
            .send({data: {name:__filename}});
        expect(res.status).toBe(409);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toBe("Course already exists");
    })
})