"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { quizMark } from "@/lib/quiz";

export async function sendQuiz(token: string, picks: number[]): Promise<{ ok: true; correct?: number; total?: number } | { ok: false; error: string }> {
  if (!/^[0-9a-f]{32}$/.test(token)) return { ok: false, error: "الرابط غير صالح" };
  if (picks.length < 1 || picks.length > 20 || picks.some((p) => !Number.isInteger(p) || p < 0 || p > 3)) {
    return { ok: false, error: "أجب عن كل الأسئلة" };
  }
  const jar = await cookies();
  const mark = quizMark(token);
  if (jar.has(mark)) return { ok: false, error: "وصلت إجاباتك من هذا الجهاز من قبل. شكراً لك." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_quiz", { p_token: token, p_picks: picks });
  if (error) return { ok: false, error: /[؀-ۿ]/.test(error.message) && !/[A-Za-z]{4}/.test(error.message) ? error.message : "تعذّر الإرسال. حاول مرة أخرى." };
  jar.set(mark, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 60, path: "/q" });
  const r = data as { correct?: number; total?: number } | null;
  return { ok: true, correct: r?.correct, total: r?.total };
}
