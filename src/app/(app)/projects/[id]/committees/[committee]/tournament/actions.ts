"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { groupTeams, qualifiers, standings, tourPoints, type Match } from "@/lib/tournaments";

export type Result = { ok: true } | { ok: false; error: string };

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}

function done(project: string, item: string) {
  revalidatePath(`/projects/${project}/committees/sports/tournament/${item}`);
  revalidatePath(`/projects/${project}/committees/sports`);
  return { ok: true } as const;
}

const ids = z.object({ project: z.uuid(), item: z.uuid() });

export async function generateFixtures(project: string, item: string, mode: "league" | "group" | "ko", teams?: string[]): Promise<Result> {
  if (!ids.safeParse({ project, item }).success || !["league", "group", "ko"].includes(mode)) return { ok: false, error: "بيانات غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("generate_fixtures", { p_item: item, p_mode: mode, p_teams: teams ?? null });
  if (error) return { ok: false, error: dbError(error, "تعذّر توليد الجدول") };
  return done(project, item);
}

const score = z.coerce.number().int("النتيجة رقم صحيح").min(0, "النتيجة من 0 إلى 999").max(999, "النتيجة من 0 إلى 999");

/** تسجيل نتيجة. بعد آخر مباراة في المجموعات يُبنى خروج المغلوب تلقائياً لأول وثاني كل مجموعة. */
export async function recordMatch(project: string, item: string, match: string, home: string, away: string, meeting: string | null): Promise<Result & { built?: boolean }> {
  const h = score.safeParse(home), a = score.safeParse(away);
  if (!h.success || !a.success || home.trim() === "" || away.trim() === "") return { ok: false, error: "اكتب النتيجة بالأرقام" };
  if (!ids.safeParse({ project, item }).success || !z.uuid().safeParse(match).success) return { ok: false, error: "بيانات غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_match", { p_match: match, p_home: h.data, p_away: a.data, p_meeting: meeting });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ النتيجة") };

  const [{ data: ms }, { data: it }] = await Promise.all([
    supabase.from("tournament_matches").select("id, stage, grp, round, slot, home, away, home_score, away_score, meeting_id").eq("item_id", item),
    supabase.from("committee_plan_items").select("data").eq("id", item).maybeSingle(),
  ]);
  const all = (ms ?? []) as Match[];
  const groups = all.filter((m) => m.stage === "group");
  let built = false;
  if (groups.length && groups.every((m) => m.home_score !== null) && !all.some((m) => m.stage === "ko")) {
    const pts = tourPoints((it?.data ?? {}) as Record<string, unknown>);
    const tables = [...groupTeams(groups).entries()].map(([g, teams]) => standings(teams, groups.filter((m) => m.grp === g), pts));
    const { error: e2 } = await supabase.rpc("generate_fixtures", { p_item: item, p_mode: "ko", p_teams: qualifiers(tables) });
    if (e2) return { ok: false, error: dbError(e2, "حُفظت النتيجة وتعذّر بناء خروج المغلوب") };
    built = true;
  }
  return { ...done(project, item), built };
}

export async function swapTeams(project: string, item: string, a: string, b: string): Promise<Result> {
  if (!ids.safeParse({ project, item }).success) return { ok: false, error: "بيانات غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("swap_ko_teams", { p_item: item, p_a: a, p_b: b });
  if (error) return { ok: false, error: dbError(error, "تعذّر التبديل") };
  return done(project, item);
}
