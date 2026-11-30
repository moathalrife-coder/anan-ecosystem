import type { IconName, Role, RoleAssignment, Section, StageLevel } from "@/lib/roles";
import { ruleFor, type RuleRow } from "@/lib/approvals";

/** بنود الميزانية التقديرية كما في التصميم (Proposal) */
export type BudgetLine = { name: string; group: "committee" | "type" | "general"; note?: string; amount: number };

export const COMMITTEE_LINES: { name: string; icon: IconName }[] = [
  { name: "التطويري", icon: "book" },
  { name: "التربوي", icon: "book" },
  { name: "الفعاليات", icon: "star" },
  { name: "الرياضي", icon: "flag" },
  { name: "التغذية", icon: "package" },
  { name: "اللوجستي", icon: "package" },
  { name: "التحفيزي", icon: "star" },
  { name: "الإعلامي", icon: "camera" },
];
export const GENERAL_LINES = ["الجوائز", "مكافآت المشرفين", "الطوارئ"];

export type ProposalStatus = "draft" | "submitted" | "returned" | "rejected" | "commissioned";
export type ProposalStep = "stage_leader" | "project_manager" | "top_management" | "commission";

export const STATUS_LABEL: Record<ProposalStatus, string> = {
  draft: "مسودة",
  submitted: "قيد الاعتماد",
  returned: "مُعاد للتعديل",
  rejected: "مرفوض",
  commissioned: "مُعمَّد",
};
export const STATUS_TONE: Record<ProposalStatus, "neutral" | "info" | "warning" | "danger" | "success"> = {
  draft: "neutral",
  submitted: "info",
  returned: "warning",
  rejected: "danger",
  commissioned: "success",
};

export const STEP_LABEL: Record<ProposalStep, string> = {
  stage_leader: "قائد المرحلة",
  project_manager: "مدير المشاريع",
  top_management: "الإدارة العليا",
  commission: "التعميد",
};

export const STEP_ORDER: ProposalStep[] = ["stage_leader", "project_manager", "top_management", "commission"];

export const DECISION_LABEL: Record<string, string> = {
  submit: "رُفع",
  approve: "اعتمد",
  return: "أعاد للتعديل",
  reject: "رفض",
  commission: "عمّد المشروع",
  request: "طلب",
};
export const PART_LABEL: Record<string, string> = { ok: "معتمدة", back: "تُعاد للتعديل", no: "مرفوضة" };

export const total = (b: BudgetLine[]) => b.reduce((s, l) => s + (Number(l.amount) || 0), 0);


export const WRITER_ROLES: Role[] = ["top_management", "project_manager", "stage_leader", "project_leader", "committee_head", "supervisor"];

/** مرآة لـ private.can_decide_step في القاعدة (للعرض فقط؛ القاعدة تفرض) */
export function canDecideStep(a: RoleAssignment[], step: ProposalStep, s: Section, l: StageLevel) {
  const inSec = (x: RoleAssignment) => x.section === null || x.section === s;
  const role: Role = step === "stage_leader" ? "stage_leader" : step === "top_management" ? "top_management" : "project_manager";
  return a.some((x) => x.role === role && inSec(x) && (role !== "stage_leader" || x.stage_level === l));
}

type ProjectScope = { section: Section; stage_level: StageLevel; leader_id: string | null; status?: string };

/** المشروع المغلق أو المؤرشف للقراءة فقط (مرآة لـ private.project_is_locked) */
export const isLocked = (p: { status?: string }) => p.status === "closed" || p.status === "archived";

/** مرآة لـ private.can_edit_project (للعرض فقط) */
export function canEditProject(userId: string, a: RoleAssignment[], p: ProjectScope) {
  const inSec = (x: RoleAssignment) => x.section === null || x.section === p.section;
  return (
    a.some((x) => x.role === "project_manager" && inSec(x)) ||
    a.some((x) => x.role === "stage_leader" && inSec(x) && x.stage_level === p.stage_level) ||
    (p.leader_id === userId && a.some((x) => x.role === "project_leader"))
  );
}

/** من يكتب في المشروع: محرره، والمشروع غير مغلق */
export const canWriteProject = (userId: string, a: RoleAssignment[], p: ProjectScope) => !isLocked(p) && canEditProject(userId, a, p);

/** من يعتمد الانتقال بين المراحل: مدير المشاريع، وقائد المرحلة في نطاقه ما لم تجعلها القاعدة لمدير المشاريع فقط */
export function canDecideAdvance(a: RoleAssignment[], p: ProjectScope & { id: string }, rules: RuleRow[] = []) {
  const inSec = (x: RoleAssignment) => x.section === null || x.section === p.section;
  return (
    a.some((x) => x.role === "project_manager" && inSec(x)) ||
    (ruleFor(rules, "phase_advance", p.id) === "stage_leader" &&
      a.some((x) => x.role === "stage_leader" && inSec(x) && x.stage_level === p.stage_level))
  );
}

export const isPMIn = (a: RoleAssignment[], s: Section) => a.some((x) => x.role === "project_manager" && (x.section === null || x.section === s));
