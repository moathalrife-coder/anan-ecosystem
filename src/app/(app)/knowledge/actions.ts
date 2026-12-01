"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type Result = { ok: true } | { ok: false; error: string };
const uuid = /^[0-9a-f-]{36}$/i;
const err = (m: string | undefined, f: string) => (m && /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : f);

export async function addKnowledge(section: string, stage: string | null, category: string | null, body: string, context: string): Promise<Result> {
  if (section !== "boys" && section !== "girls") return { ok: false, error: "اختر القسم" };
  if (stage && !["primary", "intermediate", "secondary"].includes(stage)) return { ok: false, error: "مرحلة غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_knowledge", {
    p_section: section, p_stage: stage, p_category: category?.slice(0, 60) ?? null,
    p_body: body.trim().slice(0, 500), p_context: context.trim().slice(0, 1000) || null,
  });
  if (error) return { ok: false, error: err(error.message, "تعذّر إضافة التوصية") };
  revalidatePath("/knowledge");
  return { ok: true };
}

export async function removeKnowledge(id: string): Promise<Result> {
  if (!uuid.test(id)) return { ok: false, error: "توصية غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_knowledge", { p_id: id });
  if (error) return { ok: false, error: err(error.message, "تعذّر الحذف") };
  revalidatePath("/knowledge");
  return { ok: true };
}

export async function applyKnowledge(rec: string, project: string): Promise<Result> {
  if (!uuid.test(rec) || !uuid.test(project)) return { ok: false, error: "اختر المشروع" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("use_knowledge", { p_rec: rec, p_project: project });
  if (error) return { ok: false, error: err(error.message, "تعذّر إضافة التوصية للمشروع") };
  revalidatePath("/knowledge");
  revalidatePath(`/projects/${project}`, "layout");
  return { ok: true };
}
