import "server-only";
import { createClient } from "@/lib/supabase/server";
import { committeeOf, type Committee } from "@/lib/team";
import type { Evaluation, FeedbackForm, FeedbackResponse, Rating, Report, Stats, TeamRow } from "@/lib/closing";

export type ClosingData = {
  evaluation: Evaluation | null;
  team: TeamRow[];
  forms: FeedbackForm[];
  responses: FeedbackResponse[];
  report: Report | null;
  stats: Stats | null;
};

export async function getClosing(projectId: string, editor: boolean): Promise<ClosingData> {
  const supabase = await createClient();
  const [e, tm, r, rp, st, f, fr] = await Promise.all([
    supabase.from("project_evaluations").select("goals, scores, raters, raters_by, note, status, completed_at").eq("project_id", projectId).maybeSingle(),
    supabase.from("team_members").select("user_id, committee, is_head, profile:profiles!team_members_user_id_fkey(full_name)").eq("project_id", projectId),
    editor ? supabase.from("project_team_ratings").select("user_id, rating, note").eq("project_id", projectId) : Promise.resolve({ data: [] }),
    supabase.from("project_reports")
      .select("went_well, improve, leader_note, status, submitted_by, submitted_at, decided_at, decision_note, decider:profiles!project_reports_decided_by_fkey(full_name)")
      .eq("project_id", projectId).maybeSingle(),
    supabase.rpc("project_report_stats", { p_project: projectId }),
    editor ? supabase.from("feedback_forms").select("who, token, open").eq("project_id", projectId) : Promise.resolve({ data: [] }),
    editor ? supabase.from("feedback_responses").select("who, scores, comment, created_at").eq("project_id", projectId).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);
  const ratings = new Map(((r.data ?? []) as { user_id: string; rating: Rating; note: string | null }[]).map((x) => [x.user_id, x]));
  const byUser = new Map<string, TeamRow>();
  for (const m of (tm.data ?? []) as unknown as { user_id: string; committee: Committee | null; is_head: boolean; profile: { full_name: string } | null }[]) {
    const row = byUser.get(m.user_id) ?? {
      user_id: m.user_id, name: m.profile?.full_name ?? "عضو", roles: [], head: false,
      rating: ratings.get(m.user_id)?.rating ?? null, note: ratings.get(m.user_id)?.note ?? null,
    };
    row.roles.push(m.committee ? `${m.is_head ? "مسؤول " : ""}${committeeOf(m.committee)}` : "الفريق");
    row.head ||= m.is_head;
    byUser.set(m.user_id, row);
  }
  const team = [...byUser.values()].sort((a, b) => Number(b.head) - Number(a.head) || a.name.localeCompare(b.name, "ar"));

  const rep = rp.data as (Omit<Report, "decider"> & { decider: { full_name: string } | null }) | null;
  return {
    evaluation: (e.data as Evaluation | null) ?? null,
    team,
    forms: (f.data ?? []) as FeedbackForm[],
    responses: (fr.data ?? []) as FeedbackResponse[],
    report: rep ? { ...rep, decider: rep.decider?.full_name ?? null } : null,
    stats: (st.data as Stats | null) ?? null,
  };
}
