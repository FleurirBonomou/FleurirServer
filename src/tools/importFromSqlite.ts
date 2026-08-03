/**
 * Import des données de l'ancienne application (Fleurir/Fleurir_stable) vers
 * la base Postgres (FleurirTest).
 *
 * La base SQLite source est ouverte en LECTURE SEULE : elle n'est jamais
 * modifiée. L'import est idempotent : les cours et questions déjà présents
 * (contraintes UNIQUE sur `name` et `question`) sont simplement ignorés.
 *
 * Usage : npm run db:import-sqlite [chemin/vers/fleurir_db.db]
 */
import "dotenv/config";
import { DatabaseSync } from "node:sqlite";
import { eq } from "drizzle-orm";
import { db } from "../db/connection";
import { courseTable } from "../db/schema/course";
import { questionTable } from "../db/schema/question";

/** Chemin de la base SQLite (surchargable en argument). */
const SQLITE_PATH =
    process.argv[2] ?? "/home/bonomou/Fleurir/Fleurir_stable/fleurir_db.db";

/** Mapping des types de l'ancienne app (Model.py) vers les types serveur. */
const TYPE_MAP: Record<string, string> = {
    "0": "True",
    "1": "False",
    "2": "Multiple choice",
    "3": "Text",
    "4": "Number",
};

interface SourceCourse {
    id: number
    name: string
}

interface SourceQuestion {
    questionId: number
    courseId: number
    type: number | string
    question: string
    answer: string
    historic: string
    source: string
    grade: number
}

async function main(): Promise<void> {
    // 1. Lecture seule de la base source : aucun risque d'altération.
    let source: DatabaseSync;
    try {
        source = new DatabaseSync(SQLITE_PATH, { readOnly: true });
    } catch (error) {
        console.error(`Impossible d'ouvrir la base SQLite : ${SQLITE_PATH}`);
        console.error(error);
        process.exit(1);
    }

    const courseRows = source
        .prepare("SELECT course_id AS id, name FROM courses ORDER BY course_id")
        .all() as unknown as SourceCourse[];
    const questionRows = source
        .prepare(
            `SELECT question_id AS "questionId", course_id AS "courseId", type,
                    question, answer, historic, source, grade
             FROM questions ORDER BY question_id`,
        )
        .all() as unknown as SourceQuestion[];
    source.close();

    console.log(`Source : ${courseRows.length} cours, ${questionRows.length} questions.`);

    // 2. Import des cours d'abord (les questions s'y rattachent par FK).
    // course_id de l'ancienne base -> id de la table `course` Postgres.
    const courseIdMap = new Map<number, number>();
    let importedCourses = 0;
    for (const course of courseRows) {
        const [inserted] = await db
            .insert(courseTable)
            .values({ name: course.name })
            .onConflictDoNothing()
            .returning({ id: courseTable.id });
        if (inserted) {
            courseIdMap.set(course.id, inserted.id);
            importedCourses++;
            continue;
        }
        const [existing] = await db
            .select({ id: courseTable.id })
            .from(courseTable)
            .where(eq(courseTable.name, course.name));
        if (existing) courseIdMap.set(course.id, existing.id);
    }
    console.log(`Cours importés : ${importedCourses} (${courseRows.length - importedCourses} déjà présents).`);

    // 3. Import des questions, en traduisant le type et en rattachant le cours.
    let importedQuestions = 0;
    let skippedNoCourse = 0;
    let skippedDuplicate = 0;
    let skippedUnknownType = 0;
    for (const question of questionRows) {
        const courseId = courseIdMap.get(question.courseId);
        if (courseId === undefined) {
            skippedNoCourse++;
            continue;
        }
        const type = TYPE_MAP[String(question.type)];
        if (type === undefined) {
            skippedUnknownType++;
            console.warn(`Type inconnu (${question.type}) pour la question ${question.questionId}, ignorée.`);
            continue;
        }
        const [inserted] = await db
            .insert(questionTable)
            .values({
                question: question.question,
                source: question.source,
                history: question.historic,
                answer: question.answer,
                grade: question.grade,
                type,
                courseId,
            })
            .onConflictDoNothing()
            .returning({ id: questionTable.id });
        if (inserted) importedQuestions++;
        else skippedDuplicate++;
    }
    console.log(
        `Questions importées : ${importedQuestions} ` +
        `(déjà présentes : ${skippedDuplicate}, sans cours : ${skippedNoCourse}, type inconnu : ${skippedUnknownType}).`,
    );

    await db.$client.end();
}

main().catch((error) => {
    console.error("Import échoué :");
    console.error(error);
    process.exit(1);
});
