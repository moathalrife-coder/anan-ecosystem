import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Health } from "@/lib/participants";
import type { AttState, FieldGroup, FieldKid, FieldMeeting, FieldNote, FieldSegment, FieldTask } from "@/lib/attendance";

/** بيانات شاشة المشرف: اللقاءات وبرامجها، والمجموعات والمشاركون المرئيون (RLS)، والحضور والملاحظات، ومهامي */
export async function getField(projectId: string, userId: string) {
  const supabase = await createClient();
  const [m, s, g, p, h, a, n, t] = await Promise.all([
    supabase.from("meetings").select("id, meeting_date, start_min, end_min, prep_min, close_min, place, own_program, held_at")
      .eq("project_id", projectId).order("meeting_date").order("start_min"),
    supabase.from("program_segments").select("id, meeting_id, title, duration_min, committee").eq("project_id", projectId).order("sort"),
    supabase.from("project_groups").select("id, name, supervisor_id, sup:profiles!project_groups_supervisor_id_fkey(full_name)")
      .eq("project_id", projectId).order("sort").order("created_at"),
    supabase.from("participants").select("id, name, age, group_id, diet").eq("project_id", projectId).eq("status", "active").order("name"),
    supabase.from("participant_health").select("participant_id, condition, allergy, meds, emergency").eq("project_id", projectId),
    supabase.from("attendance").select("meeting_id, participant_id, state").eq("project_id", projectId),
    supabase.from("participant_notes").select("id, participant_id, meeting_id, body, created_by, created_at, by:profiles!participant_notes_created_by_fkey(full_name)")
      .eq("project_id", projectId).order("created_at", { ascending: false }),
    // مهام اللقاءات (الإعداد والتنفيذ والإغلاق) وإعداد المشروع المرئية، ومهامي المفتوحة الأخرى
    supabase.from("tasks")
      .select("id, title, committee, due_on, status, stage, meeting_id, assignee_id, outputs, action_key, as:profiles!tasks_assignee_id_fkey(full_name)")
      .eq("project_id", projectId).neq("status", "cancelled")
      .or(`meeting_id.not.is.null,stage.eq.prep,and(assignee_id.eq.${userId},status.in.(open,returned))`)
      .order("due_on", { ascending: true, nullsFirst: false }).order("created_at").limit(800),
  ]);
  const meetings = ((m.data ?? []) as Omit<FieldMeeting, "n">[]).map((x, i) => ({ ...x, n: i + 1 }));
  const health = new Map(((h.data ?? []) as (Health & { participant_id: string })[]).map(({ participant_id, ...x }) => [participant_id, x]));
  const kids: FieldKid[] = ((p.data ?? []) as Omit<FieldKid, "health">[]).map((x) => ({ ...x, health: health.get(x.id) ?? null }));
  const groups: FieldGroup[] = ((g.data ?? []) as unknown as (Omit<FieldGroup, "supervisor"> & { sup: { full_name: string } | null })[])
    .map(({ sup, ...x }) => ({ ...x, supervisor: sup?.full_name ?? null }));
  const att: Record<string, Record<string, AttState>> = {};
  for (const r of (a.data ?? []) as { meeting_id: string; participant_id: string; state: AttState }[]) (att[r.meeting_id] ??= {})[r.participant_id] = r.state;
  const notes: FieldNote[] = ((n.data ?? []) as unknown as { id: string; participant_id: string; meeting_id: string | null; body: string; created_by: string; created_at: string; by: { full_name: string } | null }[])
    .map((x) => ({ id: x.id, participant_id: x.participant_id, meeting_id: x.meeting_id, body: x.body, by: x.by?.full_name ?? "", mine: x.created_by === userId, at: x.created_at }));
  return {
    meetings,
    segments: (s.data ?? []) as FieldSegment[],
    groups,
    kids,
    att,
    notes,
    tasks: ((t.data ?? []) as unknown as (Omit<FieldTask, "assignee" | "quick"> & { outputs: { type: string }[]; action_key: string | null; as: { full_name: string } | null })[])
      .map(({ outputs, action_key, as, ...x }) => ({
        ...x,
        assignee: as?.full_name ?? null,
        quick: !action_key && outputs.length > 0 && outputs.every((o) => o.type === "check"),
      })),
  };
}
