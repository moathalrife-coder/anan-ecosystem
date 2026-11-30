import type { Metadata } from "next";
import { getProject, getProjectStages } from "@/lib/data/projects";
import { getCurrentUser } from "@/lib/auth/session";
import { canDecideAdvance, canWriteProject, isLocked, isPMIn } from "@/lib/proposals";
import { StagesBoard } from "@/components/projects/StagesBoard";
import { getRules } from "@/lib/data/approvals";

export const metadata: Metadata = { title: "المراحل والجاهزية" };

export default async function StagesPage({ params, searchParams }: PageProps<"/projects/[id]/stages">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await getCurrentUser();
  const project = (await getProject(id))!;
  const [{ requirements, transitions }, rules] = await Promise.all([getProjectStages(id), getRules()]);
  const ph = Number(sp.phase);
  return (
    <StagesBoard
      projectId={project.id}
      currentPhase={project.current_phase}
      requirements={requirements}
      transitions={transitions}
      canEdit={canWriteProject(user.id, user.assignments, project)}
      canDecide={!isLocked(project) && canDecideAdvance(user.assignments, project, rules)}
      isPM={!isLocked(project) && isPMIn(user.assignments, project.section)}
      initialPhase={ph >= 1 && ph <= 6 ? ph : undefined}
    />
  );
}
