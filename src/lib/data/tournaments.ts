import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { PlanItem } from "@/lib/plans";
import type { Match } from "@/lib/tournaments";

export async function getTournament(projectId: string, itemId: string) {
  const supabase = await createClient();
  const [item, matches, meetings, members] = await Promise.all([
    supabase.from("committee_plan_items").select("id, committee, part, meeting_id, title, data, sort")
      .eq("id", itemId).eq("project_id", projectId).eq("committee", "sports").eq("part", "tournaments").maybeSingle(),
    supabase.from("tournament_matches").select("id, stage, grp, round, slot, home, away, home_score, away_score, meeting_id")
      .eq("item_id", itemId).order("round").order("slot"),
    supabase.from("meetings").select("id, meeting_date").eq("project_id", projectId).order("meeting_date").order("start_min"),
    supabase.from("team_members").select("user_id").eq("project_id", projectId).eq("committee", "sports"),
  ]);
  return {
    item: item.data as PlanItem | null,
    matches: (matches.data ?? []) as Match[],
    meetings: (meetings.data ?? []) as { id: string; meeting_date: string }[],
    memberIds: (members.data ?? []).map((m) => m.user_id as string),
  };
}
