"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { sentCookie } from "@/lib/feedbackMark";

export async function sendFeedback(token: string, scores: number[], comment: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^[0-9a-f]{32}$/.test(token)) return { ok: false, error: "الرابط غير صالح" };
  if (scores.length < 1 || scores.length > 10 || scores.some((s) => !Number.isInteger(s) || s < 1 || s > 5)) {
    return { ok: false, error: "قيّم كل سؤال من 1 إلى 5" };
  }
  const jar = await cookies();
  const mark = sentCookie(token);
  if (jar.has(mark)) return { ok: false, error: "وصل تقييمك من هذا الجهاز من قبل. شكراً لك." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_feedback", { p_token: token, p_scores: scores, p_comment: comment.trim().slice(0, 500) || null });
  if (error) return { ok: false, error: /[؀-ۿ]/.test(error.message) && !/[A-Za-z]{4}/.test(error.message) ? error.message : "تعذّر الإرسال. حاول مرة أخرى." };
  jar.set(mark, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 180, path: "/f" });
  return { ok: true };
}
