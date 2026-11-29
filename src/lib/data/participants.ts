import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Health, PGroup, Participant } from "@/lib/participants";

const COLS = "id, name, age, guardian_name, guardian_phone, pay, discount, discount_note, diet, group_id, source, status, review, review_of, withdraw, created_at";

/** مشاركو المشروع ومجموعاته، والملف الصحي لمن يحق له (RLS تحدد ما يصل) */
export async function getParticipants(projectId: string, canManage: boolean) {
  const supabase = await createClient();
  const [p, g, h, r] = await Promise.all([
    supabase.from("participants").select(COLS).eq("project_id", projectId).order("created_at"),
    supabase.from("project_groups").select("id, name, supervisor_id, sort, sup:profiles!project_groups_supervisor_id_fkey(full_name)")
      .eq("project_id", projectId).order("sort").order("created_at"),
    supabase.from("participant_health").select("participant_id, condition, allergy, meds, emergency").eq("project_id", projectId),
    canManage ? supabase.rpc("project_returning", { p_project: projectId }) : Promise.resolve({ data: [] }),
  ]);
  const health = new Map(((h.data ?? []) as (Health & { participant_id: string })[]).map(({ participant_id, ...x }) => [participant_id, x]));
  const returning = new Set(((r.data ?? []) as unknown as string[]).map(String));
  const participants = ((p.data ?? []) as Omit<Participant, "health" | "returning">[]).map((x) => ({
    ...x,
    health: health.get(x.id) ?? null,
    returning: returning.has(x.id),
  })) as Participant[];
  const groups = ((g.data ?? []) as unknown as (Omit<PGroup, "supervisor"> & { sup: { full_name: string } | null })[])
    .map(({ sup, ...x }) => ({ ...x, supervisor: sup?.full_name ?? null }));
  return { participants, groups };
}

/** المشاركون في كل المشاريع التي يراها المستخدم (للصفحة العامة) */
export async function participantsOverview() {
  const supabase = await createClient();
  const { data } = await supabase.from("participants")
    .select("id, name, age, pay, status, group_id, project_id, guardian_phone, project:projects(name, stage_level, status)")
    .neq("status", "review").order("created_at", { ascending: false }).limit(3000);
  return (data ?? []) as unknown as {
    id: string; name: string; age: number | null; pay: Participant["pay"]; status: Participant["status"]; group_id: string | null;
    project_id: string; guardian_phone: string | null; project: { name: string; stage_level: string; status: string } | null;
  }[];
}
