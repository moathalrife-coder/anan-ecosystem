import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { listProjects } from "@/lib/data/projects";
import { listProposals } from "@/lib/data/proposals";
import { canDecideStep, STATUS_LABEL, STATUS_TONE, STEP_LABEL, WRITER_ROLES } from "@/lib/proposals";
import { ButtonLink } from "@/components/ui/Button";
import { formatDate } from "@/lib/format";
import { canSeeNav, PHASE_NAMES, PROJECT_STATUS_LABEL, SECTION_LABEL, STAGE_LABEL } from "@/lib/roles";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { ExportButton } from "@/components/export/ExportButton";
import { PrintHeader } from "@/components/export/PrintFrame";

export const metadata: Metadata = { title: "المشاريع" };

export default async function ProjectsPage() {
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "projects", user.grants)) return <Forbidden title="المشاريع" />;
  const [projects, proposals] = await Promise.all([listProjects(), listProposals()]);
  const canWrite = user.roles.some((r) => WRITER_ROLES.includes(r));
  const open = proposals.filter((p) => p.status !== "commissioned");
  const awaiting = (p: (typeof proposals)[number]) =>
    p.status === "submitted" && p.step && canDecideStep(user.assignments, p.step, p.section, p.stage_level);
  open.sort((a, b) => Number(awaiting(b)) - Number(awaiting(a)));

  return (
    <PageBody>
      <PrintHeader title="المشاريع" />
      <TitleTile
        crumb="المشاريع"
        title="المشاريع"
        meta={<span>{projects.length} مشروع ضمن صلاحياتك</span>}
        actions={
          <>
            {canWrite && (
              <ButtonLink href="/projects/proposals/new" variant="onNavy">
                <Icon name="plus" size={18} />
                مقترح جديد
              </ButtonLink>
            )}
            {projects.length > 0 && <ExportButton onNavy />}
          </>
        }
      />
      {open.length > 0 && (
        <Card className="no-print">
          <CardTitle>
            <Icon name="checklist" size={24} className="text-blue" />
            المقترحات
          </CardTitle>
          <ul className="m-0 p-0 list-none flex flex-col">
            {open.map((p) => (
              <li key={p.id} className="border-t border-line first:border-t-0">
                <Link href={`/projects/proposals/${p.id}`} className="no-underline flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 min-h-11 text-navy">
                  <span className="flex-1 min-w-[200px] flex flex-col">
                    <span className="font-semibold text-[14.5px]">{p.name}</span>
                    <span className="text-[13px] text-muted">
                      {p.author?.full_name ?? ""} · {STAGE_LABEL[p.stage_level]} · {SECTION_LABEL[p.section]} · آخر تحديث {formatDate(p.updated_at)}
                    </span>
                  </span>
                  {awaiting(p) ? (
                    <Badge tone="warning">بانتظار قرارك</Badge>
                  ) : (
                    <Badge tone={STATUS_TONE[p.status]}>
                      {p.status === "submitted" && p.step ? `عند ${STEP_LABEL[p.step]}` : STATUS_LABEL[p.status]}
                    </Badge>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card>
        {projects.length === 0 ? (
          <>
            <CardTitle>
              <Icon name="projects" size={24} className="text-blue" />
              لا توجد مشاريع ضمن صلاحياتك بعد
            </CardTitle>
            <Caption>
              المشاريع تُنشأ من تعميد المقترحات: اكتب مقترحاً، فيمر بسلسلة الاعتماد حتى يعمّده مدير المشاريع. كل دور يرى هنا ما
              يخصه فقط: قائد المرحلة مشاريع مرحلته وقسمه، وقائد المشروع مشروعه، والمشرف المشاريع التي هو في فريقها.
            </Caption>
          </>
        ) : (
          <div className="border border-line rounded-[12px] overflow-x-auto">
            <table className="w-full border-collapse text-[14px]">
              <thead>
                <tr className="bg-surface-2 text-muted">
                  {["المشروع", "القسم", "المرحلة الدراسية", "مرحلة المشروع", "الحالة", "قائد المشروع"].map((h) => (
                    <th key={h} className="text-start font-semibold px-3 py-2.5 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id} className="border-t border-line hover:bg-soft">
                    <td className="px-3 py-2.5 font-semibold min-w-[180px]">
                      <Link href={`/projects/${p.id}`} className="no-underline inline-flex items-center gap-2 min-h-10">
                        <Icon name="projects" size={20} />
                        {p.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{SECTION_LABEL[p.section]}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{STAGE_LABEL[p.stage_level]}</td>
                    <td className="px-3 py-2.5 min-w-[140px]">{p.current_phase}. {PHASE_NAMES[p.current_phase - 1]}</td>
                    <td className="px-3 py-2.5"><Badge tone="info">{PROJECT_STATUS_LABEL[p.status] ?? p.status}</Badge></td>
                    <td className="px-3 py-2.5 min-w-[140px]">{p.leader?.full_name ?? "لم يُحدد"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </PageBody>
  );
}
