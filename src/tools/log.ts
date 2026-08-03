import { db } from "../db/connection";
import { logTable } from "../db/schema/log";
import type { Request, Response } from "express";

export async function log(
    level: "DEBUG" | "INFO" | "WARNING" | "ERROR" | "CRITICAL",
    message: string,
    res?: Response,
    req?: Request,
    response_code?: number,
    user_id?: number,
) {
    if (process.env.TEST) return;
    await db.insert(logTable).values({
        level,
        message,
        userId: user_id ?? res?.locals.user_id ?? null,
        requestMethod: req?.method ?? "UNKNOWN",
        requestUrl: req?.url,
        responseCode: response_code,
    });
    const date = new Date().toLocaleDateString('en-GB', {
        timeZone: 'Europe/Paris',
        year: '2-digit',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    });
    console.log(
        `(${date}) [${level}] ${
        user_id ? user_id + "=>> " : req?.ip ? req.ip + "=>> " : ""
        }${message}`,
    );
}