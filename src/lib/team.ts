import type { IconName, RoleAssignment, Section, StageLevel } from "@/lib/roles";

export type Committee =
  | "development" | "educational" | "events" | "sports" | "food" | "logistics" | "motivation" | "media" | "improvement";

/** اللجان التسع بترتيب التصميم */
export const COMMITTEES: { key: Committee; label: string; short: string; icon: IconName }[] = [
  { key: "development", label: "اللجنة التطويرية", short: "التطويرية", icon: "course" },
  { key: "educational", label: "اللجنة التربوية", short: "التربوية", icon: "book" },
  { key: "events", label: "لجنة الفعاليات", short: "الفعاليات", icon: "trophy" },
  { key: "sports", label: "اللجنة الرياضية", short: "الرياضية", icon: "sports" },
  { key: "food", label: "لجنة التغذية", short: "التغذية", icon: "meal" },
  { key: "logistics", label: "اللجنة اللوجستية", short: "اللوجستية", icon: "logistics" },
  { key: "motivation", label: "اللجنة التحفيزية", short: "التحفيزية", icon: "star" },
  { key: "media", label: "اللجنة الإعلامية", short: "الإعلامية", icon: "camera" },
  { key: "improvement", label: "لجنة التطوير", short: "التطوير", icon: "idea" },
];
export const COMMITTEE_LABEL = Object.fromEntries(COMMITTEES.map((c) => [c.key, c.label])) as Record<Committee, string>;
export const committeeOf = (k: Committee | null) => (k ? COMMITTEE_LABEL[k] : "قيادة المشروع");
export const committeeIcon = (k: Committee | null): IconName => COMMITTEES.find((c) => c.key === k)?.icon ?? "flag";

export type TeamStatus = "draft" | "stage_review" | "pm_review" | "approved" | "returned";
export const TEAM_STATUS_LABEL: Record<TeamStatus, string> = {
  draft: "مسودة",
  stage_review: "بانتظار اعتماد قائد المرحلة",
  pm_review: "بانتظار اعتماد مدير المشاريع",
  approved: "معتمد",
  returned: "مُعاد للتعديل",
};
export const TEAM_STATUS_TONE: Record<TeamStatus, "neutral" | "info" | "warning" | "success" | "danger"> = {
  draft: "neutral",
  stage_review: "info",
  pm_review: "info",
  approved: "success",
  returned: "warning",
};

export const RATINGS = ["أ", "ب", "ج", "د"] as const;

// ------------------------------------------------------------------ المهام

export type OutputType = "text" | "pdf" | "image" | "video" | "link" | "action" | "check";
export type Output = { type: OutputType; note?: string };

export const OUTPUTS: { key: OutputType; label: string; icon: IconName; hint: string }[] = [
  { key: "text", label: "نص", icon: "text", hint: "ما الذي يُكتب؟ مثال: ملخص التنسيق مع المطعم" },
  { key: "pdf", label: "ملف PDF", icon: "pdf", hint: "أي ملف؟ مثال: PDF العرض المالي" },
  { key: "image", label: "صورة", icon: "image", hint: "ماذا تُظهر؟ مثال: صورة الموقع بعد التجهيز" },
  { key: "video", label: "فيديو", icon: "video", hint: "ماذا يحتوي؟ مثال: مقطع ملخص اللقاء" },
  { key: "link", label: "رابط", icon: "link", hint: "رابط لماذا؟ مثال: رابط نموذج التسجيل" },
  { key: "action", label: "إجراء في المنظومة", icon: "settings", hint: "" },
  { key: "check", label: "تأكيد فقط", icon: "check", hint: "" },
];
export const OUTPUT_LABEL = Object.fromEntries(OUTPUTS.map((o) => [o.key, o.label])) as Record<OutputType, string>;
export const OUTPUT_ICON = Object.fromEntries(OUTPUTS.map((o) => [o.key, o.icon])) as Record<OutputType, IconName>;

/** الإجراءات التي تُغلق المهام تلقائياً (ما يُنفَّذ منها الآن، والباقي يُفعَّل مع مرحلته) */
export const ACTIONS: { key: string; label: string; ready: boolean }[] = [
  { key: "team.submit", label: "رفع الفريق للاعتماد", ready: true },
  { key: "team.approve", label: "اعتماد الفريق", ready: true },
  { key: "committee.plan", label: "رفع خطة اللجنة", ready: false },
  { key: "schedule.send", label: "إرسال الجدول للفريق", ready: false },
  { key: "invoice.add", label: "تسجيل فاتورة", ready: false },
  { key: "media.upload", label: "رفع مواد الإعلامية", ready: false },
  { key: "minutes.close", label: "إغلاق محضر اجتماع", ready: false },
  { key: "attendance.record", label: "تسجيل الحضور", ready: false },
  { key: "design.request", label: "طلب تصميم", ready: false },
];
export const actionLabel = (k: string | null) => ACTIONS.find((a) => a.key === k)?.label ?? "إجراء في المنظومة";

export type TaskStatus = "open" | "review" | "returned" | "done" | "cancelled";

/** حالة العرض: المتأخرة تُميَّز عن قيد التنفيذ */
export function taskState(status: TaskStatus, due: string | null, today: string) {
  if (status === "done") return { label: "مكتملة", tone: "success" as const };
  if (status === "cancelled") return { label: "ملغاة", tone: "neutral" as const };
  if (status === "review") return { label: "بانتظار الاعتماد", tone: "warning" as const };
  if (status === "returned") return { label: "مُعادة للتعديل", tone: "danger" as const };
  if (due && due < today) return { label: "متأخرة", tone: "danger" as const };
  return { label: "قيد التنفيذ", tone: due === today ? ("warning" as const) : ("info" as const) };
}

export type Urgency = "late" | "today" | "week" | "later" | "done";
export const URGENCY_LABEL: Record<Urgency, string> = { late: "متأخرة", today: "اليوم", week: "هذا الأسبوع", later: "لاحقاً", done: "مكتملة" };
export const URGENCY_DOT: Record<Urgency, string> = { late: "#c22b33", today: "#f6881f", week: "#3560ac", later: "#8eaddf", done: "#1baf7a" };

export function urgency(status: TaskStatus, due: string | null, today: string): Urgency {
  if (status === "done" || status === "cancelled") return "done";
  if (!due) return "later";
  if (due < today) return "late";
  if (due === today) return "today";
  const d = (Date.parse(due) - Date.parse(today)) / 86400000;
  return d <= 7 ? "week" : "later";
}

export function dueText(due: string | null, today: string) {
  if (!due) return "بلا موعد";
  const d = Math.round((Date.parse(due) - Date.parse(today)) / 86400000);
  if (d < 0) return `متأخرة ${-d === 1 ? "يوماً" : -d === 2 ? "يومين" : `${-d} أيام`}`;
  if (d === 0) return "اليوم";
  if (d === 1) return "غداً";
  return `بعد ${d === 2 ? "يومين" : `${d} أيام`}`;
}

/** اليوم بتوقيت الرياض بصيغة YYYY-MM-DD */
export const riyadhToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());

type Scope = { section: Section; stage_level: StageLevel; leader_id: string | null };
const inSec = (s: Section) => (x: RoleAssignment) => x.section === null || x.section === s;

/** مرآة لـ decide_team (للعرض فقط) */
export function canDecideTeam(a: RoleAssignment[], p: Scope & { team_status: TeamStatus }) {
  const pm = a.some((x) => x.role === "project_manager" && inSec(p.section)(x));
  if (p.team_status === "pm_review") return pm;
  if (p.team_status === "stage_review")
    return pm || a.some((x) => x.role === "stage_leader" && inSec(p.section)(x) && x.stage_level === p.stage_level);
  return false;
}
