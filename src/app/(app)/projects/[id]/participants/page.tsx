import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getTeam } from "@/lib/data/team";
import { getParticipants } from "@/lib/data/participants";
import { getCurrentUser } from "@/lib/auth/session";
import { canEditProject } from "@/lib/proposals";
import { participantsView } from "@/lib/participantsAccess";
import { ParticipantsBoard } from "@/components/participants/ParticipantsBoard";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";

export const metadata: Metadata = { title: "المشاركون والمجموعات" };

export default async function ProjectParticipantsPage({ params }: PageProps<"/projects/[id]/participants">) {
  const { id } = await params;
  const [user, project, { members }] = await Promise.all([getCurrentUser(), getProject(id), getTeam(id)]);
  const p = project!;
  const editor = canEditProject(user.id, user.assignments, p) && p.status === "active";
  const { participants, groups } = await getParticipants(id, editor);
  const myGroups = groups.filter((g) => g.supervisor_id === user.id).map((g) => g.id);
  const view = participantsView({
    editor, assignments: user.assignments, grants: user.grants, section: p.section,
    food: members.some((m) => m.user_id === user.id && m.committee === "food"), supervises: myGroups.length > 0,
  }) ?? (canEditProject(user.id, user.assignments, p) ? "full" : null);
  if (!view) {
    return (
      <Card>
        <CardTitle><Icon name="lock" size={22} className="text-blue" />المشاركون ليسوا ضمن نطاقك</CardTitle>
        <Caption>يرى المشاركين قائد المشروع ومن فوقه، ومشرف كل مجموعة لمجموعته، ولجنة التغذية لحاجاتهم الغذائية.</Caption>
      </Card>
    );
  }

  // مشرفو المجموعات: فريق المشروع وقائده
  const people = new Map<string, string>();
  if (p.leader_id) people.set(p.leader_id, p.leader?.full_name ?? "قائد المشروع");
  for (const m of members) if (!people.has(m.user_id)) people.set(m.user_id, m.full_name);

  return (
    <ParticipantsBoard
      projectId={id}
      projectName={p.name}
      target={p.target_count ?? 0}
      participants={participants}
      groups={groups}
      view={view}
      myGroups={myGroups}
      people={[...people].map(([pid, name]) => ({ id: pid, name })).sort((a, b) => a.name.localeCompare(b.name, "ar"))}
    />
  );
}
