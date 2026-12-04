/**
 * Sélection « aléatoire réfléchie » de la prochaine question.
 *
 * Portage TypeScript du ChooseAlgo (échelle de grades) avec les défauts
 * corrigés : pas de loi géométrique (tirage pondéré lisible), pas de files en
 * mémoire (état persisté en DB via lastAskedAt/askCount/lastCorrect), pas de
 * crash sous 15 questions. Module pur : aucune I/O, donc testable.
 * Les réglages (grades, ancienneté, bonus) viennent d'une ReviewConfig
 * injectée — défaut : DEFAULT_REVIEW_CONFIG.
 */

/** Grade de maîtrise d'une question : 0 = nouvelle, 3 = bien maîtrisée. */
export type QuestionGrade = 0 | 1 | 2 | 3

/** Ce que l'algo a besoin de savoir d'une question candidate. */
export interface ChooseQuestionCandidate {
    id: number
    grade: QuestionGrade
    /** null = jamais posée. */
    lastAskedAt: Date | null
    askCount: number
    /** null = jamais répondu. */
    lastCorrect: boolean | null
}

/**
 * Réglages du tirage, modifiables depuis la page Settings. Valeurs exprimées en
 * unités lisibles (jours, heures, minutes) puis converties en ms par l'algo.
 */
export interface ReviewConfig {
    /** Une question jamais posée est traitée comme posée il y a ce nombre de jours. */
    neverAskedAgeDays: number
    /** Unité d'ancienneté : 1 point de poids par heure écoulée. */
    recencyUnitHours: number
    /** Multiplicateur appliqué aux questions ratées à la dernière tentative. */
    failureBonus: number
    /** Poids de chaque grade dans le tirage (0 sort d'autant plus souvent qu'il est grand). */
    weightGrade0: number
    weightGrade1: number
    weightGrade2: number
    weightGrade3: number
    /** Grade attribuée après une réponse fausse (remise à zéro par défaut). */
    wrongResetGrade: QuestionGrade
    /** Grade maximale atteignable (plafond des bonnes réponses). */
    maxGrade: QuestionGrade
    /** Objectif de questions à réviser par jour (affiché dans le header de session). */
    dailyQuestionGoal: number
    /** Si true, on ne tire que les questions de la liste (courseId) ; sinon toutes les questions. */
    useList: boolean
}

/** Réglages par défaut : le comportement historique de l'algo. */
export const DEFAULT_REVIEW_CONFIG: ReviewConfig = {
    neverAskedAgeDays: 7,
    recencyUnitHours: 1,
    failureBonus: 2,
    weightGrade0: 10,
    weightGrade1: 5,
    weightGrade2: 2,
    weightGrade3: 1,
    wrongResetGrade: 0,
    maxGrade: 3,
    dailyQuestionGoal: 100,
    useList: false,
}

export interface ChooseQuestionOptions {
    /** Horloge injectable pour les tests. */
    now?: Date
    /** Générateur injectable pour les tests. */
    random?: () => number
    /** Réglages du tirage ; défaut : DEFAULT_REVIEW_CONFIG. */
    config?: ReviewConfig
}

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

/** Poids des grades depuis la config. */
function gradeWeightsOf(config: ReviewConfig): Record<QuestionGrade, number> {
    return {
        0: config.weightGrade0,
        1: config.weightGrade1,
        2: config.weightGrade2,
        3: config.weightGrade3,
    }
}

/** Poids d'une question : grade × ancienneté × bonus échec. */
function weightOf(candidate: ChooseQuestionCandidate, now: Date, config: ReviewConfig): number {
    const gradeWeight = gradeWeightsOf(config)[candidate.grade]
    const ageMs =
        candidate.lastAskedAt === null
            ? config.neverAskedAgeDays * DAY_MS
            : Math.max(0, now.getTime() - candidate.lastAskedAt.getTime())
    const recency = 1 + ageMs / (config.recencyUnitHours * HOUR_MS)
    const failure = candidate.lastCorrect === false ? config.failureBonus : 1
    return gradeWeight * recency * failure
}

/** Choisit l'id de la question suivante, ou null s'il n'y en a aucune. */
export function chooseNextQuestion(
    candidates: ChooseQuestionCandidate[],
    options: ChooseQuestionOptions = {},
): number | null {
    const { now = new Date(), random = Math.random, config = DEFAULT_REVIEW_CONFIG } = options

    // Aucune question en réserve : le tirage n'a rien à proposer.
    if (candidates.length === 0) return null

    // Tirage pondéré : chaque question a une chance proportionnelle à son poids.
    const weights = candidates.map((candidate) => weightOf(candidate, now, config))
    const total = weights.reduce((sum, w) => sum + w, 0)
    let remainder = random() * total
    for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i]
        const weight = weights[i]
        if (candidate === undefined || weight === undefined) continue
        remainder -= weight
        if (remainder <= 0) return candidate.id
    }
    return candidates[candidates.length - 1]?.id ?? null
}

/** Nouvelle grade après une réponse : correct → +1 (plafonné à maxGrade), faux → grade - 1 (plancher 0). */
export function nextGrade(
    grade: QuestionGrade,
    correct: boolean,
    config: ReviewConfig = DEFAULT_REVIEW_CONFIG,
): QuestionGrade {
    if (correct) return Math.min(config.maxGrade, grade + 1) as QuestionGrade
    return Math.max(0, grade - 1) as QuestionGrade
}
