import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getProject } from "@/lib/data/projects";
import { getCommitteePlan } from "@/lib/data/plans";
import { getCurrentUser } from "@/lib/auth/session";
import { canEditProject } from "@/lib/proposals";
import { COMMITTEES, type Committee } from "@/lib/team";
import { CommitteeBoard } from "@/components/plans/CommitteeBoard";

export async function generateMetadata({ params }: PageProps<"/projects/[id]/committees/[committee]">): Promise<Metadata> {
  const { committee } = await params;
  return { title: COMMITTEES.find((c) => c.key === committee)?.label ?? "اللجنة" };
}

export default async function CommitteePage({ params }: PageProps<"/projects/[id]/committees/[committee]">) {
  const { id, committee } = await params;
  const def = COMMITTEES.find((c) => c.key === committee);
  if (!def) notFound();
  const [user, project, data] = await Promise.all([getCurrentUser(), getProject(id), getCommitteePlan(id, def.key)]);
  const p = project!;
  const editor = canEditProject(user.id, user.assignments, p);
  const me = data.members.find((m) => m.user_id === user.id);
  return (
    <CommitteeBoard
      projectId={p.id}
      committee={def.key as Committee}
      active={p.active_committees}
      data={data}
      canWrite={editor || !!me}
      canSubmit={editor || !!me?.is_head}
      canDecide={editor}
      userId={user.id}
      canEditTemplates={user.roles.includes("project_manager") || user.grants.includes("edit_templates")}
    />
  );
}
