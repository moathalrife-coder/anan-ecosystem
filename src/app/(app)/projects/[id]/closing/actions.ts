"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { RATINGS, type Goal, type Rating } from "@/lib/closing";

export type Result<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) ? m : fallback;
}
const uuid = /^[0-9a-f-]{36}$/i;
const LV = ["achieved", "partial", "missed"];
const refresh = (project: string) => revalidatePath(`/projects/${project}`, "layout");

async function call(project: string, fn: string, args: Record<string, unknown>, fallback: string): Promise<Result> {
  if (!uuid.test(project)) return { ok: false, error: "مشروع غير صالح" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, { p_project: project, ...args });
  if (error) return { ok: false, error: dbError(error, fallback) };
  refresh(project);
  return { ok: true, data };
}

export async function saveEvaluation(project: string, goals: Goal[], note: string) {
  const g = goals.slice(0, 30).map((x) => ({ text: x.text.trim().slice(0, 500), level: x.level && LV.includes(x.level) ? x.level : null }));
  return call(project, "save_evaluation", { p_goals: g, p_note: note.trim().slice(0, 1000) || null }, "تعذّر حفظ التقييم");
}

export async function rateMember(project: string, user: string, rating: Rating | null, note: string) {
  if (!uuid.test(user) || (rating && !RATINGS.includes(rating))) return { ok: false, error: "تقييم غير صالح" } as const;
  return call(project, "rate_team_member", { p_user: user, p_rating: rating, p_note: note.trim().slice(0, 300) || null }, "تعذّر حفظ التقييم");
}

export const completeEvaluation = async (project: string) => call(project, "complete_evaluation", {}, "تعذّر إكمال التقييم");
export const reopenEvaluation = async (project: string) => call(project, "reopen_evaluation", {}, "تعذّر إعادة فتح التقييم");
export const openFeedback = async (project: string) => call(project, "open_feedback", {}, "تعذّر فتح الرابط");
export const closeFeedback = async (project: string) => call(project, "close_feedback", {}, "تعذّر إغلاق الرابط");

const lines = (l: string[]) => l.map((x) => x.trim().slice(0, 300)).filter((x) => x.length >= 2).slice(0, 20);
export async function saveReport(project: string, wentWell: string[], improve: string[], note: string) {
  return call(project, "save_report", { p_went_well: lines(wentWell), p_improve: lines(improve), p_note: note.trim().slice(0, 2000) || null },
    "تعذّر حفظ التقرير");
}
export const submitReport = async (project: string) => call(project, "submit_report", {}, "تعذّر إرسال التقرير");
export async function decideReport(project: string, approve: boolean, note: string) {
  return call(project, "decide_report", { p_approve: approve, p_note: note.trim().slice(0, 1000) || null }, "تعذّر تنفيذ القرار");
}
