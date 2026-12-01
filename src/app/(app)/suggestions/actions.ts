"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type Result = { ok: true } | { ok: false; error: string };
const err = (m: string | undefined, f: string) => (m && /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : f);

export async function submitSuggestion(kind: string, topic: string, body: string, anonymous: boolean): Promise<Result> {
  if (!["suggestion", "question", "complaint"].includes(kind)) return { ok: false, error: "اختر النوع" };
  if (!["site", "programs", "other"].includes(topic)) return { ok: false, error: "اختر الموضوع" };
  if (body.trim().length < 5) return { ok: false, error: "اكتب ما تريد إرساله" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_suggestion", {
    p_kind: kind, p_topic: topic, p_body: body.trim().slice(0, 2000), p_anonymous: anonymous,
  });
  if (error) return { ok: false, error: err(error.message, "تعذّر الإرسال") };
  revalidatePath("/suggestions");
  return { ok: true };
}

export async function answerSuggestion(id: string, status: string, reply: string): Promise<Result> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "غير صالح" };
  if (!["new", "reviewing", "done", "declined"].includes(status)) return { ok: false, error: "اختر الحالة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("answer_suggestion", { p_id: id, p_status: status, p_reply: reply.trim().slice(0, 2000) || null });
  if (error) return { ok: false, error: err(error.message, "تعذّر الحفظ") };
  revalidatePath("/suggestions");
  return { ok: true };
}
