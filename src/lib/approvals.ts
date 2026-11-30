import type { RoleAssignment, Section, StageLevel } from "@/lib/roles";

/**
 * صلاحيات الاعتماد القابلة للتغيير (مرآة لـ private.rule_options في القاعدة).
 * أول خيار في كل نقطة هو الافتراضي المطابق لملف التسليم.
 */
export type RuleKey =
  | "proposal_chain" | "team_approval" | "phase_advance" | "plan_approval"
  | "move_normal" | "move_emergency" | "invoice_approval" | "change_approval";

export const APPROVAL_POINTS: {
  key: RuleKey;
  label: string;
  hint: string;
  perProject: boolean;
  options: { value: string; label: string }[];
}[] = [
  {
    key: "proposal_chain", label: "اعتماد المقترح", hint: "مسار المقترح قبل أن يصير مشروعاً.", perProject: false,
    options: [
      { value: "full", label: "قائد المرحلة، ثم مدير المشاريع، ثم الإدارة العليا" },
      { value: "skip_top", label: "قائد المرحلة، ثم مدير المشاريع (بدون الإدارة العليا)" },
    ],
  },
  {
    key: "team_approval", label: "اعتماد فريق المشروع", hint: "بعد أن يرفع قائد المشروع الفريق واللجان.", perProject: true,
    options: [
      { value: "stage_then_pm", label: "قائد المرحلة، ثم مدير المشاريع" },
      { value: "stage_only", label: "قائد المرحلة فقط" },
      { value: "pm_only", label: "مدير المشاريع فقط" },
    ],
  },
  {
    key: "plan_approval", label: "اعتماد خطط اللجان", hint: "حين يرفع مسؤول اللجنة جزءاً من خطتها.", perProject: true,
    options: [
      { value: "project_leader", label: "قائد المشروع" },
      { value: "stage_leader", label: "قائد المرحلة" },
    ],
  },
  {
    key: "phase_advance", label: "الانتقال بين مراحل المشروع", hint: "طلب قائد المشروع الانتقال للمرحلة التالية.", perProject: true,
    options: [
      { value: "stage_leader", label: "قائد المرحلة" },
      { value: "project_manager", label: "مدير المشاريع فقط" },
    ],
  },
  {
    key: "move_normal", label: "المناقلة بين البنود", hint: "نقل مبلغ من بند لآخر بعد اعتماد الميزانية.", perProject: true,
    options: [
      { value: "stage_leader", label: "قائد المرحلة" },
      { value: "project_manager", label: "مدير المشاريع فقط" },
      { value: "project_leader", label: "قائد المشروع مباشرة (تُنفّذ فوراً)" },
    ],
  },
  {
    key: "move_emergency", label: "المناقلة من بند الطوارئ", hint: "السحب من «الطوارئ» إلى أي بند.", perProject: true,
    options: [
      { value: "project_manager", label: "مدير المشاريع" },
      { value: "stage_leader", label: "قائد المرحلة" },
      { value: "project_leader", label: "قائد المشروع مباشرة (تُنفّذ فوراً)" },
    ],
  },
  {
    key: "invoice_approval", label: "اعتماد الفواتير", hint: "مدير المشاريع ومن مُنح «اعتماد الفواتير» يعتمدان دائماً.", perProject: true,
    options: [
      { value: "accountant", label: "المحاسب" },
      { value: "accountant_or_stage", label: "المحاسب أو قائد المرحلة" },
    ],
  },
  {
    key: "change_approval", label: "التغييرات بعد اعتماد المشروع", hint: "تغيير موعد أو مكان، وطلب تعديل البطاقة. لا يعتمد أحد طلبه.", perProject: true,
    options: [
      { value: "stage_then_pm", label: "قائد المرحلة، ثم مدير المشاريع" },
      { value: "stage_only", label: "قائد المرحلة فقط" },
      { value: "pm_only", label: "مدير المشاريع فقط" },
    ],
  },
];

export type RuleRow = { key: RuleKey; project_id: string | null; value: string };

/** القاعدة النافذة: استثناء المشروع، ثم العامة، ثم الافتراضي */
export function ruleFor(rules: RuleRow[], key: RuleKey, projectId: string | null) {
  return (
    (projectId ? rules.find((r) => r.key === key && r.project_id === projectId)?.value : undefined) ??
    rules.find((r) => r.key === key && r.project_id === null)?.value ??
    APPROVAL_POINTS.find((p) => p.key === key)!.options[0].value
  );
}

export const optionLabel = (key: RuleKey, value: string) =>
  APPROVAL_POINTS.find((p) => p.key === key)?.options.find((o) => o.value === value)?.label ?? value;

type Scope = { section: Section; stage_level: StageLevel };
const inSec = (s: Section) => (x: RoleAssignment) => x.section === null || x.section === s;
export const isPMOf = (a: RoleAssignment[], p: Scope) => a.some((x) => x.role === "project_manager" && inSec(p.section)(x));
export const isStageLeaderOf = (a: RoleAssignment[], p: Scope) =>
  a.some((x) => x.role === "stage_leader" && inSec(p.section)(x) && x.stage_level === p.stage_level);

/** مرآة لـ private.can_decide_move (للعرض فقط) */
export function canDecideMove(
  a: RoleAssignment[], p: Scope & { id: string; leader_id: string | null }, rules: RuleRow[],
  m: { requested_by: string | null }, emergency: boolean, userId: string,
) {
  if (isPMOf(a, p)) return true;
  if (m.requested_by === userId) return false;
  const r = ruleFor(rules, emergency ? "move_emergency" : "move_normal", p.id);
  if (r === "stage_leader") return isStageLeaderOf(a, p);
  if (r === "project_leader") return isStageLeaderOf(a, p) || (p.leader_id === userId && a.some((x) => x.role === "project_leader"));
  return false;
}

/** قائد المرحلة يعتمد فواتير المشروع إن سمحت القاعدة (إضافة لمن يعتمد دائماً) */
export const stageApprovesInvoices = (a: RoleAssignment[], p: Scope & { id: string }, rules: RuleRow[]) =>
  ruleFor(rules, "invoice_approval", p.id) === "accountant_or_stage" && isStageLeaderOf(a, p);
