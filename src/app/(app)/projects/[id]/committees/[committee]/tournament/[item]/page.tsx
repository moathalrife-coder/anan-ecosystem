import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getProject } from "@/lib/data/projects";
import { getTournament } from "@/lib/data/tournaments";
import { getCurrentUser } from "@/lib/auth/session";
import { canWriteProject, isLocked } from "@/lib/proposals";
import { TournamentBoard } from "@/components/plans/TournamentBoard";

export const metadata: Metadata = { title: "البطولة" };

export default async function TournamentPage({ params }: PageProps<"/projects/[id]/committees/[committee]/tournament/[item]">) {
  const { id, committee, item } = await params;
  if (committee !== "sports") notFound();
  const [user, project, data] = await Promise.all([getCurrentUser(), getProject(id), getTournament(id, item)]);
  if (!data.item || !project) notFound();
  const canWrite = canWriteProject(user.id, user.assignments, project) || (!isLocked(project) && data.memberIds.includes(user.id));
  return <TournamentBoard projectId={id} projectName={project.name} item={data.item} matches={data.matches} meetings={data.meetings} canWrite={canWrite} />;
}
