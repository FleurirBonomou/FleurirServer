import { afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../..";
import { db } from "../../db/connection";
import { reviewConfigTable } from "../../db/schema/reviewConfig";
import { DEFAULT_REVIEW_CONFIG } from "../../algo/chooseQuestion";
import { getReviewConfig, saveReviewConfig } from "../../config/reviewConfig";

afterAll(async () => {
    await saveReviewConfig(db, DEFAULT_REVIEW_CONFIG);
    await db.$client.end();
});

describe("review config routes", () => {
    it("GET returns the current config", async () => {
        const res = await request(app).get("/review/config");
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toEqual(DEFAULT_REVIEW_CONFIG);
    });

    it("PATCH partially updates and persists the config", async () => {
        const res = await request(app).patch("/review/config").send({
            data: { neverAskedAgeDays: 14, failureBonus: 3 },
        });
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toMatchObject({
            neverAskedAgeDays: 14,
            failureBonus: 3,
            weightGrade0: 10,
        });

        expect(getReviewConfig()).toMatchObject({ neverAskedAgeDays: 14, failureBonus: 3 });

        const stored = await db.select().from(reviewConfigTable);
        expect(stored[0]?.neverAskedAgeDays).toBe(14);
    });

    it("the updated config is served back by GET", async () => {
        const res = await request(app).get("/review/config");
        expect(res.body.data).toMatchObject({ neverAskedAgeDays: 14, failureBonus: 3 });
    });

    it("rejects invalid values", async () => {
        const bad = await request(app).patch("/review/config").send({ data: { failureBonus: 0 } });
        expect(bad.status).toBe(400);

        const negative = await request(app).patch("/review/config").send({ data: { neverAskedAgeDays: 0 } });
        expect(negative.status).toBe(400);

        const nonNumeric = await request(app).patch("/review/config").send({ data: { failureBonus: "x3" } });
        expect(nonNumeric.status).toBe(400);

        const empty = await request(app).patch("/review/config").send({});
        expect(empty.status).toBe(400);
    });

    it("rejects wrongResetGrade greater than maxGrade", async () => {
        const res = await request(app)
            .patch("/review/config")
            .send({ data: { wrongResetGrade: 2, maxGrade: 1 } });
        expect(res.status).toBe(400);
    });
});
