import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getClosing } from "@/lib/data/closing";
import { getCurrentUser } from "@/lib/auth/session";
import { canEditProject } from "@/lib/proposals";
import { isPMOf, isStageLeaderOf } from "@/lib/approvals";
import { siteUrl } from "@/lib/env";
import { ClosingBoard } from "@/components/closing/ClosingBoard";

export const metadata: Metadata = { title: "الإغلاق والأرشيف" };

export default async function ClosingPage({ params, searchParams }: PageProps<"/projects/[id]/closing">) {
  const { id } = await params;
  const sp = await searchParams;
  const [user, project] = await Promise.all([getCurrentUser(), getProject(id)]);
  const p = project!;
  const editor = canEditProject(user.id, user.assignments, p);
  const data = await getClosing(id, editor);
  const r = data.report;
  const canDecide = !!r && r.status === "submitted" && r.submitted_by !== user.id
    && (isPMOf(user.assignments, p) || isStageLeaderOf(user.assignments, p));
  return (
    <ClosingBoard
      projectId={id}
      projectName={p.name}
      data={data}
      cardGoals={p.goals}
      editable={editor && p.status === "active" && p.current_phase >= 5}
      started={p.current_phase >= 5}
      canDecide={canDecide}
      userId={user.id}
      leaderId={p.leader_id}
      base={siteUrl()}
      initial={sp.s === "report" ? "report" : "eval"}
    />
  );
}
