"use server";

import { createClient } from "@/lib/supabase/server";

const uuid = /^[0-9a-f-]{36}$/i;

/** زر «شكراً» لصاحب الفكرة: مرة واحدة لكل شخص */
export async function giveThanks(kind: "library" | "rec", id: string): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  if ((kind !== "library" && kind !== "rec") || !uuid.test(id)) return { ok: false, error: "عنصر غير صالح" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("give_thanks", { p_kind: kind, p_target: id });
  if (error) return { ok: false, error: /[؀-ۿ]/.test(error.message) && !/[A-Za-z]{4}/.test(error.message) ? error.message : "تعذّر إرسال الشكر" };
  return { ok: true, count: Number(data ?? 0) };
}
