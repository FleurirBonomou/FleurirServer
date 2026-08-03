// Miroir serveur des types de question : la même liste que le client.
// "Text" sert de valeur par défaut pour les questions créées avant l'ajout du champ.
export const QUESTION_TYPES = ["Multiple choice", "Text", "Number", "True", "False"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

// Types sans réponse ni historique (Vrai/Faux) : ces champs restent vides.
export const QUESTION_TYPES_WITHOUT_ANSWER: ReadonlySet<string> = new Set(["True", "False"]);

