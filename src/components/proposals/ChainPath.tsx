import { Icon } from "@/components/ui/Icon";
import { STEP_LABEL, STEP_ORDER, type ProposalStatus, type ProposalStep } from "@/lib/proposals";
import type { RoleAssignment, Section, StageLevel } from "@/lib/roles";

/** أول خطوة في السلسلة حسب أدوار الكاتب (مرآة لـ submit_proposal في القاعدة) */
export function firstStepFor(a: RoleAssignment[], s: Section, l: StageLevel, skipTop = false): ProposalStep {
  const inSec = (x: RoleAssignment) => x.section === null || x.section === s;
  if (a.some((x) => x.role === "project_manager" && inSec(x))) return skipTop ? "commission" : "top_management";
  if (a.some((x) => x.role === "stage_leader" && inSec(x) && x.stage_level === l)) return "project_manager";
  if (a.some((x) => x.role === "top_management" && inSec(x))) return "project_manager";
  return "stage_leader";
}

const SUB: Record<ProposalStep, string> = {
  stage_leader: "مراجعة واعتماد",
  project_manager: "مراجعة واعتماد",
  top_management: "اعتماد المشروع والميزانية",
  commission: "مدير المشاريع: التعميد وإطلاق المشروع",
};

export type StepInfo = { label: string; date?: string };

/**
 * مسار الاعتماد. current = الخطوة الحالية (null = المقترح لم يُرفع بعد).
 * done = معلومات الخطوات المنجزة (من سجل القرارات).
 */
export function ChainPath({
  first,
  current,
  status = "draft",
  done = {},
  authorLabel = "أنت",
  skipTop = false,
}: {
  first: ProposalStep;
  current: ProposalStep | null;
  status?: ProposalStatus;
  done?: Partial<Record<ProposalStep | "author", StepInfo>>;
  authorLabel?: string;
  /** قاعدة «بدون الإدارة العليا» (تبقى الخطوة إن سبق اتخاذ قرار فيها) */
  skipTop?: boolean;
}) {
  const steps = STEP_ORDER.slice(STEP_ORDER.indexOf(first)).filter((st) => !(skipTop && st === "top_management" && !done.top_management && current !== "top_management"));
  const curIdx = current ? steps.indexOf(current) : -1;
  const rows: { title: string; sub: string; state: "done" | "current" | "pending" | "stopped"; stateLabel: string; date?: string }[] = [
    {
      title: authorLabel,
      sub: "كتابة المقترح",
      state: current === null && status === "draft" ? "current" : "done",
      stateLabel: current === null && status === "draft" ? "الآن" : done.author?.label ?? "رُفع",
      date: done.author?.date,
    },
    ...steps.map((st, i) => {
      const isCur = i === curIdx;
      const isDone = status === "commissioned" || (curIdx >= 0 && i < curIdx);
      const stopped = isCur && (status === "returned" || status === "rejected");
      return {
        title: STEP_LABEL[st],
        sub: SUB[st],
        state: (isDone ? "done" : stopped ? "stopped" : isCur && status === "submitted" ? "current" : "pending") as
          | "done"
          | "current"
          | "pending"
          | "stopped",
        stateLabel: isDone
          ? done[st]?.label ?? "اعتمد"
          : stopped
            ? status === "returned"
              ? "أعاده للتعديل"
              : "رفض"
            : isCur && status === "submitted"
              ? "بانتظار القرار"
              : "لم يصل بعد",
        date: isDone || stopped ? done[st]?.date : undefined,
      };
    }),
  ];
  const tone = {
    done: "bg-success-bg text-[#0d7a63]",
    current: "bg-orange text-navy",
    pending: "bg-page text-muted",
    stopped: "bg-warning-bg text-[#8f5a00]",
  };
  return (
    <ol className="m-0 p-0 list-none flex flex-col">
      {rows.map((r, i) => (
        <li key={i} className="flex gap-3 relative pb-3 last:pb-0">
          {i < rows.length - 1 && <span aria-hidden className="absolute start-[13px] top-7 bottom-0 w-0.5 bg-line" />}
          <span className={`w-7 h-7 rounded-full inline-flex items-center justify-center flex-none z-[1] ${tone[r.state]}`}>
            <Icon name={r.state === "done" ? "check" : r.state === "stopped" ? "warning" : r.state === "current" ? "clock" : "forward"} size={16} />
          </span>
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="font-semibold text-[14px]">{r.title}</span>
            <span className="text-[13px] text-muted">{r.sub}</span>
          </span>
          <span className="text-end flex flex-col">
            <span className={`text-[13px] font-semibold ${r.state === "pending" ? "text-muted" : ""}`}>{r.stateLabel}</span>
            {r.date && <span className="text-[12px] text-muted">{r.date}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
