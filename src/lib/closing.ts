import type { IconName } from "@/lib/roles";

export type GoalLevel = "achieved" | "partial" | "missed";
export type Goal = { text: string; level: GoalLevel | null };

export const LEVELS: { key: GoalLevel; label: string; icon: IconName }[] = [
  { key: "achieved", label: "تحقق", icon: "success" },
  { key: "partial", label: "تحقق جزئياً", icon: "hourglass" },
  { key: "missed", label: "لم يتحقق", icon: "close" },
];
export const levelLabel = (l: GoalLevel | null) => LEVELS.find((x) => x.key === l)?.label ?? "لم يُحدد";

export type Who = "participant" | "guardian";
/** مرآة لـ private.feedback_questions(who, section)؛ في البنات «ابنتك» */
export const FEEDBACK_QUESTIONS: Record<Who, readonly string[]> = {
  participant: ["استمتاعك بالبرنامج", "استفادتك من الدورات", "الفعاليات والمسابقات"],
  guardian: ["رضاك عن البرنامج", "أثر البرنامج على ابنك", "التنظيم والتواصل معكم"],
};
export const WHOS: Who[] = ["participant", "guardian"];
export const WHO_LABEL: Record<Who, string> = { participant: "المشاركون", guardian: "أولياء الأمور" };

export const RATINGS = ["أ", "ب", "ج", "د"] as const;
export type Rating = (typeof RATINGS)[number];
export const RATING_HINT: Record<Rating, string> = { "أ": "متميز", "ب": "جيد جداً", "ج": "جيد", "د": "يحتاج متابعة" };

export type ScoreRow = { q: string; v: number | null };
export type Scores = Partial<Record<Who, ScoreRow[]>>;
export type Evaluation = {
  goals: Goal[];
  scores: Scores;
  raters: number | null;
  raters_by: { participant?: number; guardian?: number };
  note: string | null;
  status: "draft" | "complete";
  completed_at: string | null;
};
export type TeamRow = { user_id: string; name: string; roles: string[]; head: boolean; rating: Rating | null; note: string | null };
export type FeedbackResponse = { who: Who; scores: number[]; comment: string | null; created_at: string };
export type FeedbackForm = { who: Who; token: string; open: boolean };
export type ReportStatus = "draft" | "submitted" | "approved" | "returned";
export type Report = {
  went_well: string[];
  improve: string[];
  leader_note: string | null;
  status: ReportStatus;
  submitted_by: string | null;
  submitted_at: string | null;
  decided_at: string | null;
  decision_note: string | null;
  decider: string | null;
};
export type Stats = {
  participants: number; target: number | null; meetings: number; held: number; attendance: number | null;
  planned: number; spent: number; team: number; committees: number; decisions: number; changes: number; media: number;
  recommendations: { body: string; category: string | null }[];
};

export const REPORT_STATUS: Record<ReportStatus, { label: string; tone: "neutral" | "warning" | "success" | "danger" }> = {
  draft: { label: "مسودة", tone: "neutral" },
  submitted: { label: "بانتظار اعتماد قائد المرحلة", tone: "warning" },
  approved: { label: "معتمد", tone: "success" },
  returned: { label: "أُعيد بملاحظات", tone: "danger" },
};

/** أهداف البطاقة سطراً سطراً، مع ما حُفظ من تقييمها */
export function goalsFrom(cardGoals: string | null, saved: Goal[]): Goal[] {
  const lines = (cardGoals ?? "").split("\n").map((x) => x.replace(/^[-•*\d.)\s]+/, "").trim()).filter((x) => x.length >= 2).slice(0, 30);
  if (lines.length === 0) return saved;
  return lines.map((text) => ({ text, level: saved.find((g) => g.text === text)?.level ?? null }));
}

const avg = (l: number[]) => (l.length ? Math.round((l.reduce((a, b) => a + b, 0) / l.length) * 10) / 10 : null);
/** متوسطات الردود الحية لكل فئة ولكل سؤال */
export function summarize(rs: FeedbackResponse[]): Scores {
  return Object.fromEntries(WHOS.map((w) => [w, FEEDBACK_QUESTIONS[w].map((q, i) => ({
    q, v: avg(rs.filter((r) => r.who === w).map((r) => r.scores[i]).filter((x) => x >= 1)),
  }))]));
}
/** متوسط السؤال الأول في الفئتين (الرضا العام) */
export const overallOf = (s: Scores) => avg(WHOS.map((w) => s[w]?.[0]?.v).filter((x): x is number => typeof x === "number"));

export const pct = (a: number, b: number | null) => (b ? Math.round((a / b) * 100) : null);

/** قائمة الإغلاق: ما يمنع الإغلاق (المال والطلبات) وما يُنبَّه عليه */
export type CloseState = {
  invoices: number; reimburse: number; custody: number; moves: number; changes: number;
  tasks: number; needs: number; feedback: number;
};

export type Closure = {
  id: string;
  kind: "close" | "reopen";
  note: string | null;
  exceptions: { requirement_id: string; title: string; reason: string }[];
  tasks_closed: number | null;
  status: "pending" | "approved" | "returned" | "cancelled";
  decision_note: string | null;
  created_at: string;
  decided_at: string | null;
  requested_by: string | null;
  requester: string | null;
  decider: string | null;
};

export type BlockerKey = "invoices" | "reimburse" | "custody" | "moves" | "changes";

/** المال والطلبات المعلّقة: تمنع الإغلاق بلا استثناء. الرابط حيث تُعالج */
export const BLOCKERS: { key: BlockerKey; label: string; fix: string; tab: string }[] = [
  { key: "invoices", label: "فواتير بانتظار الاعتماد أو معادة", fix: "تُعتمد أو تُلغى", tab: "budget" },
  { key: "reimburse", label: "فواتير لم يُصرف مبلغها لصاحبها", fix: "يصرفها المحاسب", tab: "budget" },
  { key: "custody", label: "عهد لم تُسوَّ أو تحويلات لم تُستلم", fix: "يسوّيها المحاسب", tab: "budget" },
  { key: "moves", label: "مناقلات بانتظار القرار", fix: "تُعتمد أو تُرفض", tab: "budget" },
  { key: "changes", label: "طلبات تغيير بانتظار القرار", fix: "يُتخذ فيها قرار", tab: "changes" },
];

export const CLOSURE_STATUS: Record<Closure["status"], { label: string; tone: "neutral" | "warning" | "success" | "danger" }> = {
  pending: { label: "بانتظار القرار", tone: "warning" },
  approved: { label: "معتمد", tone: "success" },
  returned: { label: "أُعيد", tone: "danger" },
  cancelled: { label: "أُلغي", tone: "neutral" },
};

/** سجل أحداث الأرشيف (من project_timeline) */
export type TimelineCat = "approvals" | "finance" | "team" | "changes" | "meetings";
export type TimelineRow = { at: string; cat: TimelineCat; code: string; label: string | null; amount: number | null; n: number | null };
