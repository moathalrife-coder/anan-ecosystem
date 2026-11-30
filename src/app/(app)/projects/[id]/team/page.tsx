import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getDirectory, getTeam } from "@/lib/data/team";
import { getCurrentUser } from "@/lib/auth/session";
import { canWriteProject, isLocked, isPMIn } from "@/lib/proposals";
import { canDecideTeam } from "@/lib/team";
import { TeamBoard } from "@/components/team/TeamBoard";

export const metadata: Metadata = { title: "الفريق واللجان" };

export default async function TeamPage({ params }: PageProps<"/projects/[id]/team">) {
  const { id } = await params;
  const user = await getCurrentUser();
  const project = (await getProject(id))!;
  const editor = canWriteProject(user.id, user.assignments, project);
  const open = project.team_status === "draft" || project.team_status === "returned";
  const canEdit = editor && (open || (project.team_status === "approved" && isPMIn(user.assignments, project.section)));
  const [{ members, approvals }, directory] = await Promise.all([getTeam(id), canEdit ? getDirectory(id) : Promise.resolve([])]);
  return (
    <TeamBoard
      key={`${project.team_status}-${members.length}`}
      projectId={project.id}
      status={project.team_status}
      active={project.active_committees}
      members={members}
      directory={directory}
      canEdit={canEdit}
      canSubmit={editor && open}
      canDecide={!isLocked(project) && canDecideTeam(user.assignments, project)}
      approvals={approvals}
    />
  );
}
