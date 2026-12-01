import { notFound } from "next/navigation";
import { getProject } from "@/lib/data/projects";
import { getCurrentUser } from "@/lib/auth/session";
import { canSeeNav, SECTION_LABEL, STAGE_LABEL } from "@/lib/roles";
import { ProjectTabsAside, ProjectTabsDropdown } from "@/components/shell/ProjectTabs";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { Icon } from "@/components/ui/Icon";
import { isLocked } from "@/lib/proposals";
import { formatDate } from "@/lib/format";
import { Live } from "@/components/shell/Live";

export default async function ProjectLayout({ children, params }: LayoutProps<"/projects/[id]">) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "projects", user.grants)) return <Forbidden title="المشاريع" />;
  // RLS: إن لم يكن المشروع ضمن صلاحياته فلن يُرجَع أصلاً
  const project = await getProject(id);
  if (!project) notFound();

  return (
    <>
      <ProjectTabsAside projectId={project.id} />
      {!isLocked(project) && <Live projectId={project.id} />}
      <PageBody>
        <TitleTile
          crumb={`المشاريع / ${STAGE_LABEL[project.stage_level]} · ${SECTION_LABEL[project.section]}`}
          title={project.name}
          meta={
            <>
              {project.type && <span>{project.type.name}</span>}
              {project.season && <span>الموسم {project.season}</span>}
              <span>قائد المشروع: {project.leader?.full_name ?? "لم يُحدد"}</span>
              {project.stage_leader && <span>قائد المرحلة: {project.stage_leader.full_name}</span>}
            </>
          }
        />
        <ProjectTabsDropdown projectId={project.id} />
        {isLocked(project) && (
          <div role="status" className="rounded-[12px] bg-blue-tint text-navy p-3 text-[14px] flex items-center gap-2">
            <Icon name="lock" size={18} className="flex-none" />
            <span>
              المشروع مغلق{project.closed_at ? ` منذ ${formatDate(project.closed_at)}` : ""}. كل صفحاته للقراءة فقط.
            </span>
          </div>
        )}
        {children}
      </PageBody>
    </>
  );
}
