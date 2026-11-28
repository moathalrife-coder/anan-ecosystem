import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Section, StageLevel } from "@/lib/roles";
import type { Committee } from "@/lib/team";

export type DirectoryPerson = {
  user_id: string;
  full_name: string;
  phone: string | null;
  sections: (Section | "all")[];
  stage_pref: StageLevel | null;
  committees: Committee[];
  rating: string | null;
  notes: string | null;
  busy: string | null;
};

export type Member = { user_id: string; committee: Committee; is_head: boolean; full_name: string };

export type TeamApproval = { id: number; step: string; decision: string; note: string | null; at: string; actor: string | null };

/** دليل المشرفين؛ مع مشروع: مرشحو قسمه وتعارض مواعيدهم */
export async function getDirectory(projectId: string | null) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("supervisor_directory", { p_project: projectId });
  if (error) return [];
  return (data ?? []) as DirectoryPerson[];
}

export async function getTeam(projectId: string) {
  const supabase = await createClient();
  const [m, a] = await Promise.all([
    supabase
      .from("team_members")
      .select("user_id, committee, is_head, profile:profiles!team_members_user_id_fkey(full_name)")
      .eq("project_id", projectId),
    supabase
      .from("approvals")
      .select("id, step, decision, note, at, actor_id")
      .eq("entity", "team")
      .eq("entity_id", projectId)
      .order("at", { ascending: false }),
  ]);
  const members = ((m.data ?? []) as unknown as (Omit<Member, "full_name"> & { profile: { full_name: string } | null })[])
    .filter((x) => x.committee)
    .map((x) => ({ user_id: x.user_id, committee: x.committee, is_head: x.is_head, full_name: x.profile?.full_name ?? "" }));
  const approvals = (a.data ?? []) as { id: number; step: string; decision: string; note: string | null; at: string; actor_id: string | null }[];
  const ids = Array.from(new Set(approvals.map((x) => x.actor_id).filter(Boolean))) as string[];
  const { data: people } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const names = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name as string]));
  return {
    members,
    approvals: approvals.map((x) => ({ id: x.id, step: x.step, decision: x.decision, note: x.note, at: x.at, actor: x.actor_id ? names[x.actor_id] ?? null : null })),
  };
}
