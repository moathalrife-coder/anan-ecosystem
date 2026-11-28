import Link from "next/link";
import { getProject, getProjectStages } from "@/lib/data/projects";
import { getCurrentUser } from "@/lib/auth/session";
import { PHASE_NAMES } from "@/lib/roles";
import { canDecideAdvance, canEditProject } from "@/lib/proposals";
import { formatDate, formatDateTime } from "@/lib/format";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 py-2 border-t border-line first:border-t-0 text-[14.5px]">
      <span className="text-muted">{k}</span>
      <span>{v}</span>
    </div>
  );
}

export default async function ProjectOverview({ params }: PageProps<"/projects/[id]">) {
  const { id } = await params;
  const user = await getCurrentUser();
  const project = (await getProject(id))!;
  const { requirements, transitions } = await getProjectStages(id);
  const cur = project.current_phase;
  const list = requirements.filter((r) => r.phase === cur);
  const ready = list.filter((r) => r.done_at || r.exception_note).length;
  const missing = list.filter((r) => !r.done_at && !r.exception_note);
  const pct = list.length ? Math.round((ready / list.length) * 100) : 100;
  const pendingTr = transitions.find((t) => t.status === "pending");
  const canEdit = canEditProject(user.id, user.assignments, project);
  const canDecide = canDecideAdvance(user.assignments, project);

  return (
    <>
      <Card label="مراحل المشروع" className="grid! gap-x-2 gap-y-3 grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
        {PHASE_NAMES.map((name, i) => {
          const n = i + 1;
          const done = n < cur;
          const isCur = n === cur;
          return (
            <Link
              key={name}
              href={`/projects/${project.id}/stages?phase=${n}`}
              className="min-w-0 flex flex-col gap-2 p-1 rounded-[10px] no-underline text-navy hover:bg-page"
            >
              <div className={`h-1.5 rounded-full ${done ? "bg-[#0d7a63]" : isCur ? "bg-orange" : "bg-[#e8eef8]"}`} />
              <div className="flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[12px] font-semibold flex-none ${
                    done ? "bg-success-bg text-[#0d7a63]" : isCur ? "bg-orange text-navy" : "bg-[#e8eef8] text-muted"
                  }`}
                >
                  {n}
                </span>
                <span className="text-[14px] font-semibold">{name}</span>
              </div>
              <span className="text-[13px] text-muted">{done ? "مكتملة" : isCur ? "المرحلة الحالية" : "لم تبدأ"}</span>
            </Link>
          );
        })}
      </Card>

      {pendingTr && (
        <div className="rounded-[16px] bg-warning-bg text-[#8f5a00] p-4 flex flex-wrap items-center gap-3">
          <Icon name="clock" size={24} />
          <span className="flex-1 min-w-[200px] font-semibold text-[15px]">
            طلب الانتقال إلى «{PHASE_NAMES[pendingTr.to_phase - 1]}» بانتظار قائد المرحلة منذ {formatDateTime(pendingTr.created_at)}
          </span>
          {canDecide && (
            <ButtonLink href={`/projects/${project.id}/stages`}>
              <Icon name="view" size={18} />
              مراجعة الطلب
            </ButtonLink>
          )}
        </div>
      )}

      <div className="flex flex-col tabs:flex-row gap-4 items-start">
        <Card className="flex-1 min-w-0 w-full">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <CardTitle>
              <Icon name="chart" size={24} className="text-blue" />
              جاهزية «{PHASE_NAMES[cur - 1]}»
            </CardTitle>
            <span className="font-display text-[24px] font-bold">{pct}٪</span>
          </div>
          <div className="h-2 rounded-full bg-[#e8eef8] overflow-hidden" aria-hidden>
            <div className="h-full bg-[#0d7a63] rounded-full" style={{ width: `${pct}%` }} />
          </div>
          {missing.length === 0 ? (
            <Caption>كل متطلبات المرحلة الحالية مكتملة.</Caption>
          ) : (
            <>
              <span className="text-[14px] font-semibold">الناقص ({missing.length})</span>
              <ul className="m-0 p-0 list-none flex flex-col">
                {missing.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 border-t border-line first:border-t-0 text-[14.5px]">
                    <Icon name="clock" size={18} className="text-muted" />
                    <span className="flex-1 min-w-[160px]">{r.title}</span>
                    <Badge tone={r.mode === "auto" ? "info" : "neutral"}>{r.owner_label}</Badge>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <ButtonLink href={`/projects/${project.id}/stages`} variant={canEdit && !pendingTr && cur < 6 ? "primary" : "ghost"}>
              <Icon name="checklist" size={18} />
              {canEdit && !pendingTr && cur < 6 ? "المتطلبات وطلب الانتقال" : "المراحل والجاهزية"}
            </ButtonLink>
          </div>
        </Card>

        <Card className="w-full tabs:w-[340px] flex-none">
          <CardTitle className="text-[16px]!">
            <Icon name="id-card" size={22} className="text-blue" />
            عن المشروع
          </CardTitle>
          <div className="flex flex-col">
            <Row k="نوع المشروع" v={project.type?.name ?? "—"} />
            <Row k="قائد المرحلة" v={project.stage_leader?.full_name ?? "لم يُحدد"} />
            <Row k="المدة" v={project.starts_on && project.ends_on ? `${formatDate(project.starts_on)} إلى ${formatDate(project.ends_on)}` : "—"} />
            <Row k="عدد اللقاءات" v={project.meetings_count?.toString() ?? "—"} />
            <Row k="العدد المستهدف" v={project.target_count?.toString() ?? "—"} />
          </div>
          {project.proposal_id && (
            <Link href={`/projects/proposals/${project.proposal_id}`} className="text-[14px] inline-flex items-center gap-1.5 w-fit">
              <Icon name="link" size={16} />
              المقترح المعتمد
            </Link>
          )}
        </Card>
      </div>
    </>
  );
}
