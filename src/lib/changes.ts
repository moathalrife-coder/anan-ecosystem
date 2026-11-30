import type { IconName, RoleAssignment, Section, StageLevel } from "@/lib/roles";
import { COMMITTEES, type Committee } from "@/lib/team";
import { isPMOf, isStageLeaderOf, ruleFor, type RuleRow } from "@/lib/approvals";

export type ChangeKind = "date" | "budget" | "team" | "place" | "count" | "program" | "other" | "card";
export type ChangeStatus = "recorded" | "pending" | "approved" | "rejected" | "cancelled";

export const CHANGE_KINDS: { key: ChangeKind; label: string; icon: IconName }[] = [
  { key: "date", label: "موعد", icon: "calendar" },
  { key: "budget", label: "ميزانية", icon: "coins" },
  { key: "team", label: "فريق", icon: "user" },
  { key: "place", label: "مكان", icon: "home" },
  { key: "count", label: "عدد المشاركين", icon: "users" },
  { key: "program", label: "برنامج اللقاء", icon: "clock" },
  { key: "card", label: "البطاقة", icon: "id-card" },
  { key: "other", label: "أخرى", icon: "edit" },
];
export const KIND = Object.fromEntries(CHANGE_KINDS.map((k) => [k.key, k])) as Record<ChangeKind, (typeof CHANGE_KINDS)[number]>;

/** الأنواع التي تُسجَّل يدوياً من «تسجيل تغيير» (الميزانية من المناقلات، والبطاقة من طلب التعديل) */
export const MANUAL_KINDS: ChangeKind[] = ["date", "place", "team", "count", "program", "other"];
/** ما يحتاج اعتماداً قبل أن يسري (مرآة للقاعدة) */
export const needsApproval = (k: ChangeKind) => k === "date" || k === "place" || k === "card";

export const BEFORE_HINT: Partial<Record<ChangeKind, [string, string]>> = {
  date: ["الموعد السابق", "الموعد الجديد"],
  place: ["المكان السابق", "المكان الجديد"],
  team: ["من كان", "من صار"],
  count: ["العدد السابق", "العدد الجديد"],
  program: ["الفقرة كما كانت", "الفقرة بعد التعديل"],
  other: ["قبل", "بعد"],
};

export const STATUS: Record<ChangeStatus, { label: string; tone: "neutral" | "success" | "warning" | "danger" }> = {
  recorded: { label: "مسجّل", tone: "neutral" },
  pending: { label: "بانتظار الاعتماد", tone: "warning" },
  approved: { label: "معتمد", tone: "success" },
  rejected: { label: "مرفوض", tone: "danger" },
  cancelled: { label: "مسحوب", tone: "neutral" },
};

export type Affected = Committee | "team" | "parents";
export const affectedLabel = (a: string) =>
  a === "team" ? "كل الفريق" : a === "parents" ? "أولياء الأمور" : COMMITTEES.find((c) => c.key === a)?.short ?? a;

export type Change = {
  id: string;
  kind: ChangeKind;
  title: string;
  before_text: string | null;
  after_text: string | null;
  reason: string;
  affected: string[];
  status: ChangeStatus;
  payload: Record<string, unknown> | null;
  version: number | null;
  move_id: string | null;
  requested_by: string | null;
  created_at: string;
  decided_at: string | null;
  decision_note: string | null;
  by: string | null;
  decider: string | null;
};

/** عنوان التغيير مع نوعه (عنوان طلب البطاقة يحمل نوعه أصلاً) */
export const changeTitle = (c: { kind: ChangeKind; title: string }) => (c.kind === "card" ? c.title : `${KIND[c.kind].label} · ${c.title}`);

/** حقول البطاقة القابلة للتعديل بطلب */
export type CardData = {
  name: string;
  starts_on: string | null;
  ends_on: string | null;
  meetings_count: number | null;
  target_count: number | null;
  weekly: boolean;
  idea: string | null;
  goals: string | null;
};
export const CARD_FIELDS: { key: keyof CardData; label: string }[] = [
  { key: "name", label: "الاسم" },
  { key: "starts_on", label: "البداية" },
  { key: "ends_on", label: "النهاية" },
  { key: "meetings_count", label: "عدد اللقاءات" },
  { key: "target_count", label: "العدد المستهدف" },
  { key: "weekly", label: "تكليفات أسبوعية" },
  { key: "idea", label: "الفكرة" },
  { key: "goals", label: "الأهداف" },
];

export type CardVersion = { n: number; data: CardData; change_id: string | null; created_at: string; by: string | null };

/** ما تغيّر بين نسختين */
export function cardDiff(a: CardData, b: CardData) {
  const n = (v: unknown) => (typeof v === "string" ? v.trim() || null : v ?? null);
  return CARD_FIELDS.filter((f) => n(a[f.key]) !== n(b[f.key])).map((f) => f.key);
}

type Scope = { id: string; section: Section; stage_level: StageLevel };
/** مرآة لـ private.can_decide_change (للعرض فقط) */
export function canDecideChange(a: RoleAssignment[], p: Scope, rules: RuleRow[], c: { requested_by: string | null }, userId: string) {
  if (c.requested_by === userId) return false;
  if (isPMOf(a, p)) return true;
  return ruleFor(rules, "change_approval", p.id) === "stage_leader" && isStageLeaderOf(a, p);
}
