import { describe, it, expect } from "vitest";
import {
    DEFAULT_REVIEW_CONFIG,
    chooseNextQuestion,
    nextGrade,
    type ChooseQuestionCandidate,
    type ReviewConfig,
} from "./chooseQuestion";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// horloge fixe pour rendre les tests déterministes
const NOW = new Date("2026-08-02T12:00:00Z");

function candidate(partial: Partial<ChooseQuestionCandidate> & { id: number }): ChooseQuestionCandidate {
    return {
        grade: 0,
        lastAskedAt: null,
        askCount: 0,
        lastCorrect: null,
        ...partial,
    };
}

describe("chooseNextQuestion", () => {
    it("returns null when there is no question", () => {
        expect(chooseNextQuestion([], { now: NOW })).toBeNull();
    });

    it("returns the only candidate", () => {
        const result = chooseNextQuestion([candidate({ id: 42 })], { now: NOW });
        expect(result).toBe(42);
    });

    it("keeps a question asked moments ago eligible (no cooldown)", () => {
        const justAsked = candidate({ id: 1, lastAskedAt: new Date(NOW.getTime() - MINUTE) });
        expect(chooseNextQuestion([justAsked], { now: NOW })).toBe(1);
    });

    it("favours never-asked questions over recently-asked ones (weighted, not certain)", () => {
        const asked1hAgo = candidate({ id: 1, lastAskedAt: new Date(NOW.getTime() - HOUR) });
        const neverAsked = candidate({ id: 2 });
        // poids : asked = 10*2 = 20, never = 10*169 = 1690 → le tirage médian tombe sur "never"
        expect(chooseNextQuestion([asked1hAgo, neverAsked], { now: NOW, random: () => 0.5 })).toBe(2);
        // mais un tirage très bas peut encore sortir la question récente : c'est l'aspect aléatoire
        expect(chooseNextQuestion([asked1hAgo, neverAsked], { now: NOW, random: () => 0.01 })).toBe(1);
    });

    it("gives a bonus to questions answered wrongly last time", () => {
        const failed = candidate({ id: 1, lastAskedAt: new Date(NOW.getTime() - HOUR), lastCorrect: false });
        const succeeded = candidate({ id: 2, lastAskedAt: new Date(NOW.getTime() - HOUR), lastCorrect: true });
        // poids : failed = 10*2*2 = 40, succeeded = 10*2 = 20
        expect(chooseNextQuestion([failed, succeeded], { now: NOW, random: () => 0.5 })).toBe(1);
    });

    it("weights grades: grade 0 is far more likely than grade 3", () => {
        const mastered = candidate({ id: 1, grade: 3, lastAskedAt: new Date(NOW.getTime() - HOUR) });
        const fresh = candidate({ id: 2, grade: 0, lastAskedAt: new Date(NOW.getTime() - HOUR) });
        // poids : mastered = 1*2 = 2, fresh = 10*2 = 20
        expect(chooseNextQuestion([mastered, fresh], { now: NOW, random: () => 0.5 })).toBe(2);
    });

    describe("with a custom config", () => {
        it("honors custom grade weights", () => {
            const config: ReviewConfig = { ...DEFAULT_REVIEW_CONFIG, weightGrade0: 1, weightGrade1: 100 };
            const grade0 = candidate({ id: 1, grade: 0, lastAskedAt: new Date(NOW.getTime() - HOUR) });
            const grade1 = candidate({ id: 2, grade: 1, lastAskedAt: new Date(NOW.getTime() - HOUR) });
            // poids : grade0 = 1*2 = 2, grade1 = 100*2 = 200
            expect(chooseNextQuestion([grade0, grade1], { now: NOW, random: () => 0.5, config })).toBe(2);
        });

        it("honors the failure bonus strength", () => {
            const failed = candidate({ id: 1, lastAskedAt: new Date(NOW.getTime() - HOUR), lastCorrect: false });
            const succeeded = candidate({ id: 2, lastAskedAt: new Date(NOW.getTime() - HOUR), lastCorrect: true });
            // bonus 3 : failed = 60 vs succeeded = 20 → le tirage 0.6 tombe sur failed
            expect(
                chooseNextQuestion([failed, succeeded], {
                    now: NOW,
                    random: () => 0.6,
                    config: { ...DEFAULT_REVIEW_CONFIG, failureBonus: 3 },
                }),
            ).toBe(1);
            // bonus 1 : poids égaux (20/20) → le tirage 0.6 tombe sur le second
            expect(
                chooseNextQuestion([failed, succeeded], {
                    now: NOW,
                    random: () => 0.6,
                    config: { ...DEFAULT_REVIEW_CONFIG, failureBonus: 1 },
                }),
            ).toBe(2);
        });
    });
});

describe("nextGrade", () => {
    it("increments on a correct answer, capped at 3", () => {
        expect(nextGrade(0, true)).toBe(1);
        expect(nextGrade(2, true)).toBe(3);
        expect(nextGrade(3, true)).toBe(3);
    });

    it("decrements by 1 on a wrong answer, floored at 0", () => {
        expect(nextGrade(3, false)).toBe(2);
        expect(nextGrade(1, false)).toBe(0);
        expect(nextGrade(0, false)).toBe(0);
    });

    it("honors maxGrade from the config", () => {
        const config: ReviewConfig = { ...DEFAULT_REVIEW_CONFIG, wrongResetGrade: 1, maxGrade: 3 };
        expect(nextGrade(2, true, config)).toBe(3);
        expect(nextGrade(2, false, config)).toBe(1);

        const capped: ReviewConfig = { ...DEFAULT_REVIEW_CONFIG, maxGrade: 1 };
        expect(nextGrade(0, true, capped)).toBe(1);
        expect(nextGrade(1, true, capped)).toBe(1);
    });
});
