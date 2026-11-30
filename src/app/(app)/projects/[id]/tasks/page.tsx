import type { Metadata } from "next";
import { getProject } from "@/lib/data/projects";
import { getDeliveries, listTasks } from "@/lib/data/tasks";
import { getTeam } from "@/lib/data/team";
import { getCurrentUser } from "@/lib/auth/session";
import { canWriteProject, isLocked } from "@/lib/proposals";
import { riyadhToday, type Committee } from "@/lib/team";
import { TasksBoard, type CreateScope } from "@/components/tasks/TasksBoard";

export const metadata: Metadata = { title: "المهام" };

export default async function ProjectTasksPage({ params, searchParams }: PageProps<"/projects/[id]/tasks">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await getCurrentUser();
  const project = (await getProject(id))!;
  const [tasks, { members }] = await Promise.all([listTasks(id), getTeam(id)]);
  const deliveries = await getDeliveries(tasks.map((t) => t.id));
  const editor = canWriteProject(user.id, user.assignments, project);
  const headOf = isLocked(project) ? [] : members.filter((m) => m.user_id === user.id && m.is_head).map((m) => m.committee);

  const people = new Map<string, { id: string; name: string; committees: Committee[] }>();
  const add = (pid: string | null, name: string | undefined, c?: Committee) => {
    if (!pid || !name) return;
    const x = people.get(pid) ?? { id: pid, name, committees: [] };
    if (c) x.committees.push(c);
    people.set(pid, x);
  };
  add(project.leader_id, project.leader?.full_name);
  add(project.stage_leader_id, project.stage_leader?.full_name);
  members.forEach((m) => add(m.user_id, m.full_name, m.committee));

  const create: CreateScope | undefined =
    editor || headOf.length
      ? { projectId: id, all: editor, headOf, active: project.active_committees, people: Array.from(people.values()) }
      : undefined;

  return (
    <TasksBoard
      tasks={tasks}
      deliveries={deliveries}
      me={user.id}
      today={riyadhToday()}
      editable={editor ? [id] : []}
      heads={{ [id]: headOf }}
      create={create}
      openId={typeof sp.t === "string" ? sp.t : undefined}
    />
  );
}
