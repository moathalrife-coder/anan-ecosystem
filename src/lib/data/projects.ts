import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Section, StageLevel } from "@/lib/roles";
import type { Committee, TeamStatus } from "@/lib/team";

export type ProjectRow = {
  id: string;
  name: string;
  section: Section;
  stage_level: StageLevel;
  season: string | null;
  status: string;
  current_phase: number;
  closed_at: string | null;
  starts_on: string | null;
  ends_on: string | null;
  leader_id: string | null;
  stage_leader_id: string | null;
  proposal_id: string | null;
  target_count: number | null;
  meetings_count: number | null;
  weekly_assignments: boolean;
  idea: string | null;
  goals: string | null;
  team_status: TeamStatus;
  active_committees: Committee[];
  leader: { full_name: string } | null;
  stage_leader: { full_name: string } | null;
  type: { name: string } | null;
};

const COLS =
  "id, name, section, stage_level, season, status, current_phase, closed_at, starts_on, ends_on, leader_id, stage_leader_id, proposal_id, target_count, meetings_count, weekly_assignments, idea, goals, team_status, active_committees, leader:profiles!projects_leader_id_fkey(full_name), stage_leader:profiles!projects_stage_leader_id_fkey(full_name), type:project_types(name)";

/** المشاريع التي يسمح بها RLS للمستخدم الحالي */
export async function listProjects() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("projects").select(COLS).order("created_at", { ascending: false });
  if (error) throw new Error("تعذّر تحميل المشاريع");
  return (data ?? []) as unknown as ProjectRow[];
}

export const getProject = cache(async (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("projects").select(COLS).eq("id", id).maybeSingle();
  return (data as unknown as ProjectRow) ?? null;
});

export type Requirement = {
  id: string;
  phase: number;
  title: string;
  description: string | null;
  mode: "auto" | "manual";
  auto_event: string | null;
  owner_label: string;
  sort: number;
  done_at: string | null;
  proof_note: string | null;
  proof_path: string | null;
  exception_note: string | null;
  done_by_name?: string | null;
  proof_url?: string;
};

export type Transition = {
  id: string;
  from_phase: number;
  to_phase: number;
  note: string | null;
  exceptions: { requirement_id: string; title: string; reason: string }[];
  status: "pending" | "approved" | "returned";
  decision_note: string | null;
  created_at: string;
  decided_at: string | null;
  requested_by_name: string | null;
  decided_by_name: string | null;
};

/** متطلبات المشروع وطلبات الانتقال (حسب RLS) */
export async function getProjectStages(projectId: string) {
  const supabase = await createClient();
  const [reqs, trs] = await Promise.all([
    supabase
      .from("project_requirements")
      .select("id, phase, title, description, mode, auto_event, owner_label, sort, done_at, proof_note, proof_path, exception_note, done_by:profiles!project_requirements_done_by_fkey(full_name)")
      .eq("project_id", projectId)
      .order("phase")
      .order("sort"),
    supabase
      .from("phase_transitions")
      .select("id, from_phase, to_phase, note, exceptions, status, decision_note, created_at, decided_at, req:profiles!phase_transitions_requested_by_fkey(full_name), dec:profiles!phase_transitions_decided_by_fkey(full_name)")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false }),
  ]);
  const requirements = ((reqs.data ?? []) as unknown as (Requirement & { done_by: { full_name: string } | null })[]).map((r) => ({
    ...r,
    done_by_name: r.done_by?.full_name ?? null,
  }));
  const paths = requirements.map((r) => r.proof_path).filter(Boolean) as string[];
  if (paths.length) {
    const { data } = await supabase.storage.from("project-files").createSignedUrls(paths, 3600);
    const map = Object.fromEntries((data ?? []).map((d) => [d.path, d.signedUrl]));
    requirements.forEach((r) => {
      if (r.proof_path) r.proof_url = map[r.proof_path] ?? undefined;
    });
  }
  const transitions = ((trs.data ?? []) as unknown as (Transition & { req: { full_name: string } | null; dec: { full_name: string } | null })[]).map(
    (t) => ({ ...t, requested_by_name: t.req?.full_name ?? null, decided_by_name: t.dec?.full_name ?? null }),
  );
  return { requirements, transitions };
}
