import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getTeam } from "@/lib/data/team";
import { getSchedule } from "@/lib/data/schedule";
import { getTeamMeetings } from "@/lib/data/meetings";
import { getCurrentUser } from "@/lib/auth/session";
import { canWriteProject } from "@/lib/proposals";
import { riyadhToday, type Committee } from "@/lib/team";
import { MeetingsBoard, type TeamPerson } from "@/components/meetings/MeetingsBoard";

export const metadata: Metadata = { title: "الاجتماعات والقرارات" };

export default async function MeetingsPage({ params, searchParams }: PageProps<"/projects/[id]/meetings">) {
  const { id } = await params;
  const sp = await searchParams;
  const [user, project, { members }, sched, meetings] = await Promise.all([
    getCurrentUser(), getProject(id), getTeam(id), getSchedule(id), getTeamMeetings(id),
  ]);
  const p = project!;
  const canEdit = canWriteProject(user.id, user.assignments, p);
  const active = p.status === "active";
  const heads = members.filter((m) => m.user_id === user.id && m.is_head).map((m) => m.committee);

  const people = new Map<string, TeamPerson>();
  if (p.leader_id) people.set(p.leader_id, { id: p.leader_id, name: p.leader?.full_name ?? "قائد المشروع", committees: [], head: false, role: "قائد المشروع" });
  if (p.stage_leader_id && !people.has(p.stage_leader_id))
    people.set(p.stage_leader_id, { id: p.stage_leader_id, name: p.stage_leader?.full_name ?? "قائد المرحلة", committees: [], head: false, role: "قائد المرحلة" });
  for (const m of members) {
    const cur = people.get(m.user_id) ?? { id: m.user_id, name: m.full_name, committees: [] as Committee[], head: false, role: "" };
    cur.committees.push(m.committee);
    cur.head ||= m.is_head;
    people.set(m.user_id, cur);
  }

  return (
    <MeetingsBoard
      projectId={id}
      projectName={p.name}
      meetings={meetings}
      people={[...people.values()]}
      stageLeaderId={p.stage_leader_id}
      leaderId={p.leader_id}
      committees={p.active_committees}
      program={sched.meetings.map((m, i) => ({ id: m.id, label: `اللقاء ${i + 1}`, date: m.meeting_date }))}
      canEdit={canEdit && active}
      canReopen={canEdit}
      headOf={active ? heads : []}
      today={riyadhToday()}
      now={new Date().toISOString()}
      openId={typeof sp.m === "string" ? sp.m : null}
    />
  );
}
