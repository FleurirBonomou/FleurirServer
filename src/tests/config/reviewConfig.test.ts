import { afterAll, beforeAll, describe, it, expect } from "vitest";
import { db } from "../../db/connection";
import { reviewConfigTable } from "../../db/schema/reviewConfig";
import { DEFAULT_REVIEW_CONFIG, type ReviewConfig } from "../../algo/chooseQuestion";
import { getReviewConfig, loadReviewConfig, saveReviewConfig } from "../../config/reviewConfig";

const CUSTOM: ReviewConfig = {
    ...DEFAULT_REVIEW_CONFIG,
    neverAskedAgeDays: 14,
    failureBonus: 3,
    weightGrade0: 8,
};

beforeAll(async () => {
    await db.delete(reviewConfigTable);
});

afterAll(async () => {
    await db.delete(reviewConfigTable);
    await db.$client.end();
});

describe("review config", () => {
    it("loads the defaults when the table is empty", async () => {
        await loadReviewConfig(db);
        expect(getReviewConfig()).toEqual(DEFAULT_REVIEW_CONFIG);
    });

    it("saves a config and exposes it in memory", async () => {
        const saved = await saveReviewConfig(db, CUSTOM);
        expect(saved).toEqual(CUSTOM);
        expect(getReviewConfig()).toEqual(CUSTOM);
    });

    it("persists the config to the database", async () => {
        const rows = await db.select().from(reviewConfigTable);
        const stored = rows.find((row) => row.neverAskedAgeDays === CUSTOM.neverAskedAgeDays);
        expect(stored).toBeDefined();
        expect(stored?.failureBonus).toBe(CUSTOM.failureBonus);
    });

    it("re-loads the persisted config after a restart (new load)", async () => {
        // simule un redémarrage : la mémoire repart sur les défauts puis se recharge
        await loadReviewConfig(db);
        expect(getReviewConfig()).toEqual(CUSTOM);
    });
});
