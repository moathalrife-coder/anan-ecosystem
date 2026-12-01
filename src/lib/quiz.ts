export type QuizPhase = "pre" | "post" | "closed";
export type QuizStat = { n: number; pct: number | null };
export type QuizQuestion = { q: string; choices: string[]; correct: number; pre: number | null; post: number | null };
export type Quiz = {
  item_id: string;
  committee: string;
  title: string;
  phase: QuizPhase;
  /** الروابط لمن يكتب خطة اللجنة فقط */
  pre_token: string | null;
  post_token: string | null;
  /** وصلت إجابات، فالأسئلة ثابتة */
  locked: boolean;
  pre: QuizStat;
  post: QuizStat;
  questions: QuizQuestion[];
};

export const QUIZ_PHASE_LABEL: Record<QuizPhase, string> = {
  pre: "القبلية مفتوحة",
  post: "البعدية مفتوحة",
  closed: "مغلقة",
};

export const LETTERS = ["أ", "ب", "ج", "د"];
export const quizMark = (token: string) => `anan_q_${token}`;
