import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getClosing } from "@/lib/data/closing";
import { getCurrentUser } from "@/lib/auth/session";
import { canDecideAdvance, canEditProject, canWriteProject, isLocked, isPMIn } from "@/lib/proposals";
import { getRules } from "@/lib/data/approvals";
import { isPMOf, isStageLeaderOf } from "@/lib/approvals";
import { siteUrl } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { STAGE_LABEL } from "@/lib/roles";
import type { TimelineRow } from "@/lib/closing";
import { ClosingBoard } from "@/components/closing/ClosingBoard";

export const metadata: Metadata = { title: "الإغلاق والأرشيف" };

export default async function ClosingPage({ params, searchParams }: PageProps<"/projects/[id]/closing">) {
  const { id } = await params;
  const sp = await searchParams;
  const [user, project, rules] = await Promise.all([getCurrentUser(), getProject(id), getRules()]);
  const p = project!;
  const editor = canEditProject(user.id, user.assignments, p);
  const supabase = await createClient();
  const [data, tl] = await Promise.all([getClosing(id, editor), supabase.rpc("project_timeline", { p_project: id })]);
  const finance = editor || user.grants.includes("approve_invoices") || user.assignments.some((a) =>
    (a.role === "accountant" || a.role === "project_manager" || a.role === "top_management") && (a.section === null || a.section === p.section));
  const r = data.report;
  const locked = isLocked(p);
  const writer = canWriteProject(user.id, user.assignments, p);
  const pendingClose = data.closures.find((c) => c.status === "pending");
  const canDecide = !locked && !!r && r.status === "submitted" && r.submitted_by !== user.id
    && (isPMOf(user.assignments, p) || isStageLeaderOf(user.assignments, p));
  return (
    <ClosingBoard
      projectId={id}
      projectName={p.name}
      data={data}
      cardGoals={p.goals}
      editable={writer && p.status === "active" && p.current_phase >= 5}
      started={p.current_phase >= 5}
      canDecide={canDecide}
      userId={user.id}
      leaderId={p.leader_id}
      base={siteUrl()}
      initial={sp.s === "report" || sp.s === "close" || sp.s === "archive" ? sp.s : locked ? "archive" : "eval"}
      archive={{
        type: p.type?.name ?? null,
        stage: STAGE_LABEL[p.stage_level],
        leader: p.leader?.full_name ?? null,
        startsOn: p.starts_on,
        endsOn: p.ends_on,
        finance,
        firstCommittee: p.active_committees[0] ?? null,
        timeline: (tl.data ?? []) as TimelineRow[],
      }}
      close={{
        closed: locked,
        closedAt: p.closed_at,
        phase: p.current_phase,
        canRequest: writer && p.status === "active" && p.current_phase === 6,
        canDecide: !locked && !!pendingClose && pendingClose.requested_by !== user.id && canDecideAdvance(user.assignments, p, rules),
        canReopen: p.status === "closed" && isPMIn(user.assignments, p.section),
      }}
    />
  );
}
