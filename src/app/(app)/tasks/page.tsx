import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { canSeeNav } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { listProjects } from "@/lib/data/projects";
import { getDeliveries, listTasks } from "@/lib/data/tasks";
import { canWriteProject } from "@/lib/proposals";
import { riyadhToday, type Committee } from "@/lib/team";
import { TitleTile } from "@/components/shell/TitleTile";
import { PageBody } from "@/components/pages/PageBody";
import { Forbidden } from "@/components/pages/Forbidden";
import { TasksBoard } from "@/components/tasks/TasksBoard";

export const metadata: Metadata = { title: "المهام" };

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const user = await getCurrentUser();
  if (!canSeeNav(user.activeRole, "tasks", user.grants)) return <Forbidden title="المهام" />;
  const sp = await searchParams;
  const supabase = await createClient();
  const [tasks, projects, heads] = await Promise.all([
    listTasks(),
    listProjects(),
    supabase.from("team_members").select("project_id, committee").eq("user_id", user.id).eq("is_head", true),
  ]);
  const deliveries = await getDeliveries(tasks.map((t) => t.id));
  const editable = projects.filter((p) => canWriteProject(user.id, user.assignments, p)).map((p) => p.id);
  const headMap: Record<string, Committee[]> = {};
  (heads.data ?? []).forEach((h) => (headMap[h.project_id as string] ??= []).push(h.committee as Committee));
  const mineCount = tasks.filter((t) => t.assignee_id === user.id && t.status !== "done").length;

  return (
    <PageBody>
      <TitleTile
        crumb="المهام"
        title="المهام"
        meta={<span>{mineCount === 0 ? "لا مهام مفتوحة عليك" : `${mineCount} مهمة مفتوحة عليك`} · عبر كل مشاريعك</span>}
      />
      <TasksBoard
        tasks={tasks}
        deliveries={deliveries}
        me={user.id}
        today={riyadhToday()}
        editable={editable}
        heads={headMap}
        showProject
        defaultMine
        openId={typeof sp.t === "string" ? sp.t : undefined}
      />
    </PageBody>
  );
}
