import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Committee, Output, TaskStatus } from "@/lib/team";

export type TaskRow = {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  committee: Committee | null;
  assignee_id: string;
  reviewer_id: string | null;
  outputs: Output[];
  action_key: string | null;
  due_on: string | null;
  status: TaskStatus;
  source: "manual" | "system";
  stage: "planning" | "prep" | "execution" | "closing" | null;
  meeting_id: string | null;
  created_at: string;
  done_at: string | null;
  assignee: { full_name: string } | null;
  reviewer: { full_name: string } | null;
  project: { name: string } | null;
};

export type Delivery = {
  id: string;
  task_id: string;
  items: { type: string; value?: string | null; paths?: string[] | null; names?: string[] | null; urls?: string[] }[];
  delivered_at: string;
  review_status: "none" | "pending" | "accepted" | "returned";
  review_note: string | null;
  reviewed_at: string | null;
  by: { full_name: string } | null;
  rev: { full_name: string } | null;
};

const COLS =
  "id, project_id, title, description, committee, assignee_id, reviewer_id, outputs, action_key, due_on, status, source, stage, meeting_id, created_at, done_at, assignee:profiles!tasks_assignee_id_fkey(full_name), reviewer:profiles!tasks_reviewer_id_fkey(full_name), project:projects(name)";

/** مهام مشروع، أو كل المهام المرئية (RLS) حين لا يُحدد مشروع */
export async function listTasks(projectId?: string) {
  const supabase = await createClient();
  let q = supabase.from("tasks").select(COLS).neq("status", "cancelled");
  if (projectId) q = q.eq("project_id", projectId);
  const { data } = await q.order("due_on", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false }).limit(1500);
  return (data ?? []) as unknown as TaskRow[];
}

/** تسليمات المهام مع روابط موقّعة للملفات */
export async function getDeliveries(taskIds: string[]) {
  if (!taskIds.length) return {} as Record<string, Delivery[]>;
  const supabase = await createClient();
  const { data } = await supabase
    .from("task_deliveries")
    .select("id, task_id, items, delivered_at, review_status, review_note, reviewed_at, by:profiles!task_deliveries_delivered_by_fkey(full_name), rev:profiles!task_deliveries_reviewed_by_fkey(full_name)")
    .in("task_id", taskIds)
    .order("delivered_at", { ascending: false });
  const rows = (data ?? []) as unknown as Delivery[];
  const paths = rows.flatMap((d) => d.items.flatMap((i) => i.paths ?? []));
  if (paths.length) {
    const { data: signed } = await supabase.storage.from("project-files").createSignedUrls(paths, 3600);
    const map = Object.fromEntries((signed ?? []).map((s) => [s.path, s.signedUrl]));
    rows.forEach((d) => d.items.forEach((i) => (i.urls = (i.paths ?? []).map((p) => map[p] ?? ""))));
  }
  const out: Record<string, Delivery[]> = {};
  rows.forEach((d) => (out[d.task_id] ??= []).push(d));
  return out;
}
