import { describe, it, expect } from "vitest";
import { aggregateFromEvents, type AnswerEventInput } from "./answerEvent";
import { DEFAULT_REVIEW_CONFIG, type ReviewConfig } from "./chooseQuestion";

function event(partial: Partial<AnswerEventInput> & { id: string }): AnswerEventInput {
    return {
        questionId: 1,
        correct: true,
        answeredAt: new Date("2026-01-01T00:00:00Z"),
        device: "desktop",
        ...partial,
    };
}

const customConfig: ReviewConfig = {
    ...DEFAULT_REVIEW_CONFIG,
    maxGrade: 3,
    wrongResetGrade: 0,
};

describe("aggregateFromEvents", () => {
    it("returns initial state for no events", () => {
        const agg = aggregateFromEvents([], customConfig);
        expect(agg).toEqual({ grade: 0, askCount: 0, lastAskedAt: null, lastCorrect: null });
    });

    it("computes grade 1 after one correct answer", () => {
        const agg = aggregateFromEvents(
            [event({ id: "a", correct: true, answeredAt: new Date("2026-01-01T10:00:00Z") })],
            customConfig,
        );
        expect(agg.grade).toBe(1);
        expect(agg.askCount).toBe(1);
        expect(agg.lastCorrect).toBe(true);
        expect(agg.lastAskedAt).toEqual(new Date("2026-01-01T10:00:00Z"));
    });

    it("decrements grade on wrong answer then climbs back", () => {
        const events = [
            event({ id: "a", correct: true, answeredAt: new Date("2026-01-01T10:00:00Z") }),
            event({ id: "b", correct: true, answeredAt: new Date("2026-01-01T10:01:00Z") }),
            event({ id: "c", correct: false, answeredAt: new Date("2026-01-01T10:02:00Z") }),
            event({ id: "d", correct: true, answeredAt: new Date("2026-01-01T10:03:00Z") }),
        ];
        const agg = aggregateFromEvents(events, customConfig);
        // grade: 0→1→2→1→2
        expect(agg.grade).toBe(2);
        expect(agg.askCount).toBe(4);
        expect(agg.lastCorrect).toBe(true);
        expect(agg.lastAskedAt).toEqual(new Date("2026-01-01T10:03:00Z"));
    });

    it("clamps grade at maxGrade", () => {
        const events = [
            event({ id: "a", correct: true, answeredAt: new Date("2026-01-01T10:00:00Z") }),
            event({ id: "b", correct: true, answeredAt: new Date("2026-01-01T10:01:00Z") }),
            event({ id: "c", correct: true, answeredAt: new Date("2026-01-01T10:02:00Z") }),
            event({ id: "d", correct: true, answeredAt: new Date("2026-01-01T10:03:00Z") }),
        ];
        const agg = aggregateFromEvents(events, customConfig);
        // maxGrade=3, 4 correct in a row → grade stays 3
        expect(agg.grade).toBe(3);
        expect(agg.askCount).toBe(4);
    });

    it("sorts by answeredAt then id for tie-breaking", () => {
        const events = [
            event({ id: "b", correct: true, answeredAt: new Date("2026-01-01T10:00:00Z") }),
            event({ id: "a", correct: false, answeredAt: new Date("2026-01-01T10:00:00Z") }),
        ];
        const agg = aggregateFromEvents(events, customConfig);
        // same timestamp → id "a" < "b" → a first (wrong → grade 0), then b (correct → grade 1)
        expect(agg.grade).toBe(1);
        expect(agg.askCount).toBe(2);
        expect(agg.lastCorrect).toBe(true);
    });

    it("handles mixed devices", () => {
        const events = [
            event({ id: "a", correct: true, device: "mobile", answeredAt: new Date("2026-01-01T10:00:00Z") }),
            event({ id: "b", correct: true, device: "desktop", answeredAt: new Date("2026-01-01T10:01:00Z") }),
        ];
        const agg = aggregateFromEvents(events, customConfig);
        expect(agg.grade).toBe(2);
        expect(agg.askCount).toBe(2);
    });

    it("wrong answers decrement by 1, ignoring wrongResetGrade", () => {
        const cfg: ReviewConfig = { ...customConfig, wrongResetGrade: 1 };
        const events = [
            event({ id: "a", correct: true, answeredAt: new Date("2026-01-01T10:00:00Z") }),
            event({ id: "b", correct: true, answeredAt: new Date("2026-01-01T10:01:00Z") }),
            event({ id: "c", correct: false, answeredAt: new Date("2026-01-01T10:02:00Z") }),
        ];
        const agg = aggregateFromEvents(events, cfg);
        // 0→1→2→wrong décrémente d'1 (wrongResetGrade ignoré ici)
        expect(agg.grade).toBe(1);
    });

    it("does not mutate the input array", () => {
        const events = [
            event({ id: "b", correct: true, answeredAt: new Date("2026-01-01T10:01:00Z") }),
            event({ id: "a", correct: true, answeredAt: new Date("2026-01-01T10:00:00Z") }),
        ];
        const original = [...events];
        aggregateFromEvents(events, customConfig);
        expect(events[0]).toEqual(original[0]);
        expect(events[1]).toEqual(original[1]);
    });
});
