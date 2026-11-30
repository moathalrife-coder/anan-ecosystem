import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getProposal } from "@/lib/data/proposals";
import { getSchedule } from "@/lib/data/schedule";
import { getTeam } from "@/lib/data/team";
import { getDocuments, getMarketing } from "@/lib/data/card";
import { getCurrentUser } from "@/lib/auth/session";
import { canEditProject, isLocked, total } from "@/lib/proposals";
import { STAGE_LABEL } from "@/lib/roles";
import { riyadhToday } from "@/lib/team";
import { CardBoard, type CardFacts } from "@/components/card/CardBoard";
import { getCardVersions, getChanges } from "@/lib/data/changes";
import { changeApprovalText, type CardData } from "@/lib/changes";
import { getRules } from "@/lib/data/approvals";

export const metadata: Metadata = { title: "البطاقة والملف" };

export default async function ProjectCardPage({ params, searchParams }: PageProps<"/projects/[id]/card">) {
  const { id } = await params;
  const sp = await searchParams;
  const [user, project] = await Promise.all([getCurrentUser(), getProject(id)]);
  const p = project!;
  const [prop, mk, sched, { members }, docs, versions, changes, rules] = await Promise.all([
    p.proposal_id ? getProposal(p.proposal_id) : Promise.resolve(null),
    getMarketing(id), getSchedule(id), getTeam(id), getDocuments(id), getCardVersions(id), getChanges(id, 50), getRules(),
  ]);
  const locked = isLocked(p);
  const canEdit = !locked && canEditProject(user.id, user.assignments, p);
  const admin = user.assignments.some((a) => (a.role === "project_manager" || a.role === "top_management") && (a.section === null || a.section === p.section));
  const leadership = canEdit || admin || p.leader_id === user.id || members.some((m) => m.user_id === user.id && m.is_head);
  const leadersLevel = canEditProject(user.id, user.assignments, p) || admin;

  const pr = prop?.proposal ?? null;
  const approvals = (prop?.approvals ?? []).filter((a) => a.decision === "approve" || a.decision === "commission");
  const facts: CardFacts = {
    name: p.name,
    type: p.type?.name ?? "غير محدد",
    stage: STAGE_LABEL[p.stage_level],
    leader: p.leader?.full_name ?? null,
    stageLeader: p.stage_leader?.full_name ?? null,
    startsOn: p.starts_on ?? pr?.starts_on ?? null,
    endsOn: p.ends_on ?? pr?.ends_on ?? null,
    meetings: p.meetings_count ?? pr?.meetings_count ?? null,
    place: sched.schedule.base_place,
    target: p.target_count ?? pr?.target_count ?? null,
    weekly: p.weekly_assignments,
    idea: (p.idea ?? pr?.idea ?? "").trim() || null,
    goals: (p.goals ?? pr?.goals ?? "").split(/\n+/).map((g) => g.replace(/^[\s\-•\d.)]+/, "").trim()).filter(Boolean),
    budget: pr ? { total: total(pr.budget), lines: pr.budget.length } : null,
    author: pr ? { name: pr.author?.full_name ?? null, at: pr.submitted_at ?? pr.created_at } : null,
    approvals: approvals.map((a) => ({ who: (a.actor_id && prop?.names[a.actor_id]) || null, step: a.step, at: a.at })),
    proposalId: pr ? pr.id : null,
  };

  // الطاقم المتاح: القائدان ثم فريق المشروع
  const people = new Map<string, { id: string; name: string; role: string }>();
  if (p.leader_id) people.set(p.leader_id, { id: p.leader_id, name: p.leader?.full_name ?? "قائد المشروع", role: "قائد المشروع" });
  if (p.stage_leader_id && !people.has(p.stage_leader_id))
    people.set(p.stage_leader_id, { id: p.stage_leader_id, name: p.stage_leader?.full_name ?? "قائد المرحلة", role: `قائد ${STAGE_LABEL[p.stage_level]}` });
  for (const m of members) if (!people.has(m.user_id)) people.set(m.user_id, { id: m.user_id, name: m.full_name, role: m.is_head ? "مسؤول لجنة" : "مشرف" });

  const segTitles = [...new Set(sched.segments.map((s) => s.title.trim()))].filter(Boolean);
  const current: CardData = {
    name: p.name, starts_on: facts.startsOn, ends_on: facts.endsOn, meetings_count: facts.meetings, target_count: facts.target,
    weekly: p.weekly_assignments, idea: facts.idea, goals: (p.goals ?? pr?.goals ?? "").trim() || null,
  };
  const pendingCard = changes.find((c) => c.kind === "card" && c.status === "pending");
  const v = Number(sp.v);
  const sec = sp.sec === "mkt" || sp.sec === "files" ? sp.sec : "card";

  return (
    <CardBoard
      projectId={id}
      initial={sec}
      facts={facts}
      editable={canEdit && p.status === "active"}
      mk={mk}
      required={[p.leader_id, p.stage_leader_id].filter((x): x is string => !!x)}
      people={[...people.values()]}
      meetings={sched.meetings.map((m) => ({ date: m.meeting_date, start: m.start_min, end: m.end_min }))}
      segTitles={segTitles}
      docs={docs.docs}
      autoDocs={docs.auto}
      canUpload={leadership && !locked}
      leadersLevel={leadersLevel}
      canEditAll={canEdit}
      userId={user.id}
      today={riyadhToday()}
      orgEditable={admin && !locked}
      change={{
        projectId: id, current, versions,
        pending: pendingCard ? { id: pendingCard.id, title: pendingCard.title } : null,
        canRequest: canEdit && p.status === "active",
        openVersion: Number.isInteger(v) && v > 0 ? v : null,
        approvalText: changeApprovalText(rules, id),
      }}
    />
  );
}
