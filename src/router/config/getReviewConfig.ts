import type { Request, Response } from "express";
import { getReviewConfig } from "../../config/reviewConfig";

/** START ROUTER HEADER
 * @name: get review config
 * @level: user
 * @route: /review/config
 * @method: GET
 */
export default async function getReviewConfigRoute(
    _req: Request<any>,
    res: Response<any>,
) {
    return res.status(200).json({ ok: true, message: "Review config", data: getReviewConfig() });
}
