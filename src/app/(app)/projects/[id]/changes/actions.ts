"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { MANUAL_KINDS, type CardData, type ChangeKind } from "@/lib/changes";

export type Result<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}
const uuid = /^[0-9a-f-]{36}$/i;
const refresh = (project: string) => {
  revalidatePath(`/projects/${project}/changes`);
  revalidatePath(`/projects/${project}/card`);
  revalidatePath(`/projects/${project}`, "layout");
};
const cleanAffected = (a: string[]) => [...new Set(a.filter((x) => /^[a-z]{3,20}$/.test(x)))].slice(0, 12);

export async function recordChange(
  project: string,
  input: { kind: ChangeKind; title: string; before: string; after: string; reason: string; affected: string[] },
): Promise<Result<string>> {
  if (!uuid.test(project) || !MANUAL_KINDS.includes(input.kind)) return { ok: false, error: "اختر نوع التغيير" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_change", {
    p_project: project, p_kind: input.kind, p_title: input.title.trim().slice(0, 120),
    p_before: input.before.trim().slice(0, 1000), p_after: input.after.trim().slice(0, 1000),
    p_reason: input.reason.trim().slice(0, 500), p_affected: cleanAffected(input.affected),
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر تسجيل التغيير") };
  refresh(project);
  return { ok: true, data: data as string };
}

export async function requestCardChange(project: string, values: Partial<CardData>, reason: string, affected: string[]): Promise<Result<string>> {
  if (!uuid.test(project)) return { ok: false, error: "مشروع غير صالح" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("request_card_change", {
    p_project: project, p_values: values, p_reason: reason.trim().slice(0, 500), p_affected: cleanAffected(affected),
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر رفع الطلب") };
  refresh(project);
  return { ok: true, data: data as string };
}

export async function decideChange(project: string, id: string, approve: boolean, note: string): Promise<Result> {
  if (!uuid.test(id)) return { ok: false, error: "تغيير غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_change", { p_id: id, p_approve: approve, p_note: note.trim().slice(0, 500) });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ القرار") };
  refresh(project);
  return { ok: true };
}

export async function cancelChange(project: string, id: string): Promise<Result> {
  if (!uuid.test(id)) return { ok: false, error: "تغيير غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_change", { p_id: id });
  if (error) return { ok: false, error: dbError(error, "تعذّر سحب الطلب") };
  refresh(project);
  return { ok: true };
}
