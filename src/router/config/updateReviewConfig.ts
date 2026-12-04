import type { Request, Response } from "express";
import { db } from "../../db/connection";
import { getReviewConfig, saveReviewConfig } from "../../config/reviewConfig";
import type { QuestionGrade, ReviewConfig } from "../../algo/chooseQuestion";

/** START ROUTER HEADER
 * @name: update review config
 * @level: user
 * @route: /review/config
 * @method: PATCH
 */
export default async function updateReviewConfig(
    req: Request<any>,
    res: Response<any>,
) {
    try {
        if (!req.body || !req.body.data) {
            return res.status(400).json({ ok: false, message: "Parameters data is empty" });
        }
        const { data } = req.body;

        const current = getReviewConfig();
        const next: ReviewConfig = { ...current };

        const numeric = (value: unknown) => typeof value === "number" && Number.isFinite(value);
        const integer = (value: unknown, min: number, max?: number) =>
            numeric(value) &&
            Number.isInteger(value) &&
            (value as number) >= min &&
            (max === undefined || (value as number) <= max);

        const patch = (key: keyof ReviewConfig, value: unknown, validate: (v: unknown) => boolean) => {
            if (value === undefined) return;
            if (!validate(value)) throw new Error(`Invalid value for ${key}`);
            (next as unknown as Record<string, unknown>)[key] = value;
        };

        patch("neverAskedAgeDays", data.neverAskedAgeDays, (v) => integer(v, 1));
        patch("recencyUnitHours", data.recencyUnitHours, (v) => integer(v, 1));
        patch("failureBonus", data.failureBonus, (v) => numeric(v) && (v as number) >= 1);
        patch("weightGrade0", data.weightGrade0, (v) => numeric(v) && (v as number) >= 0);
        patch("weightGrade1", data.weightGrade1, (v) => numeric(v) && (v as number) >= 0);
        patch("weightGrade2", data.weightGrade2, (v) => numeric(v) && (v as number) >= 0);
        patch("weightGrade3", data.weightGrade3, (v) => numeric(v) && (v as number) >= 0);
        patch("wrongResetGrade", data.wrongResetGrade, (v) => integer(v, 0, 3));
        patch("maxGrade", data.maxGrade, (v) => integer(v, 0, 3));
        patch("dailyQuestionGoal", data.dailyQuestionGoal, (v) => integer(v, 1));
        patch("useList", data.useList, (v) => typeof v === "boolean");

        if (next.wrongResetGrade > next.maxGrade) {
            return res
                .status(400)
                .json({ ok: false, message: "wrongResetGrade must be less than or equal to maxGrade" });
        }

        const saved = await saveReviewConfig(db, next);
        return res.status(200).json({ ok: true, message: "Review config updated", data: saved });
    } catch (error: any) {
        if (error instanceof Error && error.message.startsWith("Invalid value")) {
            return res.status(400).json({ ok: false, message: error.message });
        }
        console.error(error);
        return res.status(500).json({ ok: false, message: "Internal server error" });
    }
}
