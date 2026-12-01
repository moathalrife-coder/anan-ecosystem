import type { Metadata } from "next";
import { getRules } from "@/lib/data/approvals";
import { isPMOf, isStageLeaderOf, ruleFor } from "@/lib/approvals";
import { notFound } from "next/navigation";
import { getProject } from "@/lib/data/projects";
import { getCommitteePlan } from "@/lib/data/plans";
import { getStock, listDesigns, listNeeds } from "@/lib/data/needs";
import { getCurrentUser } from "@/lib/auth/session";
import { canWriteProject, isLocked } from "@/lib/proposals";
import { COMMITTEES, type Committee } from "@/lib/team";
import { CommitteeBoard } from "@/components/plans/CommitteeBoard";
import { getQuizzes } from "@/lib/data/quizzes";
import { PLAN_PARTS } from "@/lib/plans";

export async function generateMetadata({ params }: PageProps<"/projects/[id]/committees/[committee]">): Promise<Metadata> {
  const { committee } = await params;
  return { title: COMMITTEES.find((c) => c.key === committee)?.label ?? "اللجنة" };
}

export default async function CommitteePage({ params, searchParams }: PageProps<"/projects/[id]/committees/[committee]">) {
  const { id, committee } = await params;
  const sp = await searchParams;
  const def = COMMITTEES.find((c) => c.key === committee);
  if (!def) notFound();
  const c = def.key as Committee;
  const hasQuiz = PLAN_PARTS[c].some((p) => p.fields.some((f) => f.key === "prepost"));
  const [user, project, data, rules, needs, stock, designs, quizzes] = await Promise.all([
    getCurrentUser(), getProject(id), getCommitteePlan(id, c), getRules(),
    listNeeds(id, c === "logistics" ? undefined : c), getStock(), listDesigns(id, c),
    hasQuiz ? getQuizzes(id) : Promise.resolve([]),
  ]);
  const p = project!;
  const editor = canWriteProject(user.id, user.assignments, p);
  const me = isLocked(p) ? undefined : data.members.find((m) => m.user_id === user.id);
  return (
    <CommitteeBoard
      projectId={p.id}
      committee={def.key as Committee}
      active={p.active_committees}
      data={data}
      canWrite={editor || !!me}
      canSubmit={editor || !!me?.is_head}
      canDecide={editor && (ruleFor(rules, "plan_approval", p.id) === "project_leader" || isPMOf(user.assignments, p) || isStageLeaderOf(user.assignments, p))}
      userId={user.id}
      canEditTemplates={user.roles.includes("project_manager") || user.grants.includes("edit_templates")}
      needs={needs}
      stock={stock}
      designs={designs}
      initialSec={sp.sec === "needs" || sp.sec === "designs" ? sp.sec : undefined}
      openDesign={typeof sp.d === "string" ? sp.d : undefined}
      quizzes={quizzes.filter((q) => q.committee === c)}
    />
  );
}
