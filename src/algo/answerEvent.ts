import {
    DEFAULT_REVIEW_CONFIG,
    nextGrade,
    type QuestionGrade,
    type ReviewConfig,
} from "./chooseQuestion";

/**
 * Événement de réponse tel qu'inséré dans `answer_event` (UUID généré côté
 * client). Le serveur ne le modifie jamais : l'état des questions est
 * recalculé depuis l'ensemble des événements (event sourcing).
 */
export interface AnswerEventInput {
    /** UUID client — clé d'idempotence de la sync. */
    id: string;
    questionId: number;
    correct: boolean;
    /** Horloge du client : instant réel où l'utilisateur a répondu. */
    answeredAt: Date;
    /** Appareil d'origine : 'desktop' | 'mobile'. */
    device: string;
}

/** État dérivé d'une question, recalculé depuis ses événements. */
export interface QuestionAggregate {
    grade: QuestionGrade;
    askCount: number;
    lastAskedAt: Date | null;
    lastCorrect: boolean | null;
}

/**
 * Recalcule l'état d'une question à partir de ses événements (ordre :
 * answered_at, puis UUID en bris d'égalité) en repliant `nextGrade` depuis
 * une grade initiale de 0. Pur : aucune I/O, donc testable et portable sur
 * le mobile.
 */
export function aggregateFromEvents(
    events: AnswerEventInput[],
    config: ReviewConfig = DEFAULT_REVIEW_CONFIG,
): QuestionAggregate {
    const sorted = [...events].sort((a, b) => {
        const time = a.answeredAt.getTime() - b.answeredAt.getTime();
        if (time !== 0) return time;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    let grade: QuestionGrade = 0;
    for (const event of sorted) {
        grade = nextGrade(grade, event.correct, config);
    }

    const last = sorted[sorted.length - 1];
    return {
        grade,
        askCount: sorted.length,
        lastAskedAt: last ? last.answeredAt : null,
        lastCorrect: last ? last.correct : null,
    };
}
