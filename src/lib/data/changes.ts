import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CardData, CardVersion, Change } from "@/lib/changes";

const COLS =
  "id, kind, title, before_text, after_text, reason, affected, status, payload, step, stage_at, version, move_id, requested_by, created_at, decided_at, decision_note, by:profiles!project_changes_requested_by_fkey(full_name), decider:profiles!project_changes_decided_by_fkey(full_name), stager:profiles!project_changes_stage_by_fkey(full_name)";

type Who = { full_name: string } | null;
type Raw = Omit<Change, "by" | "decider" | "stager"> & { by: Who; decider: Who; stager: Who };
const flat = (r: Raw): Change => ({
  ...r, affected: r.affected ?? [], by: r.by?.full_name ?? null, decider: r.decider?.full_name ?? null, stager: r.stager?.full_name ?? null,
});

/** سجل التغييرات في المشروع، الأحدث أولاً */
export async function getChanges(projectId: string, limit = 500): Promise<Change[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("project_changes").select(COLS).eq("project_id", projectId)
    .order("created_at", { ascending: false }).limit(limit);
  return ((data ?? []) as unknown as Raw[]).map(flat);
}

/** نسخ البطاقة، الأقدم أولاً */
export async function getCardVersions(projectId: string): Promise<CardVersion[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("project_card_versions")
    .select("n, data, change_id, created_at, by:profiles!project_card_versions_created_by_fkey(full_name)")
    .eq("project_id", projectId).order("n");
  return ((data ?? []) as unknown as { n: number; data: CardData; change_id: string | null; created_at: string; by: { full_name: string } | null }[])
    .map((v) => ({ ...v, by: v.by?.full_name ?? null }));
}
