import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { MeetingItem, TeamMeeting } from "@/lib/meetings";

const COLS =
  "id, title, kind, committee, program_meeting_id, starts_at, duration_min, remote, place, agenda, notes, status, closed_at, " +
  "invitees:meeting_invitees(user_id, attendance, p:profiles!meeting_invitees_user_id_fkey(full_name)), " +
  "items:meeting_items(id, kind, body, category, to_knowledge, created_at, task:tasks(id, status, due_on, assignee_id, outputs, committee, a:profiles!tasks_assignee_id_fkey(full_name)))";

type Raw = Omit<TeamMeeting, "invitees" | "items"> & {
  invitees: { user_id: string; attendance: TeamMeeting["invitees"][number]["attendance"]; p: { full_name: string } | null }[];
  items: (Omit<MeetingItem, "task"> & { task: (Omit<NonNullable<MeetingItem["task"]>, "assignee"> & { a: { full_name: string } | null }) | null })[];
};

/** اجتماعات الفريق في مشروع، مع المدعوين والقرارات والتوصيات */
export async function getTeamMeetings(projectId: string, only?: string) {
  const supabase = await createClient();
  let q = supabase.from("team_meetings").select(COLS).eq("project_id", projectId).order("starts_at", { ascending: false });
  if (only) q = q.eq("id", only);
  const { data } = await q;
  return ((data ?? []) as unknown as Raw[]).map((m) => ({
    ...m,
    invitees: m.invitees.map(({ p, ...i }) => ({ ...i, name: p?.full_name ?? "" })).sort((a, b) => a.name.localeCompare(b.name, "ar")),
    items: m.items
      .map(({ task, ...i }) => ({ ...i, task: task ? (({ a, ...t }) => ({ ...t, assignee: a?.full_name ?? "" }))(task) : null }))
      .sort((a, b) => a.created_at.localeCompare(b.created_at)),
  })) as TeamMeeting[];
}
