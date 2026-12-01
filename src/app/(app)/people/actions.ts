"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { readSensitive, type Sensitive } from "@/lib/data/sensitive";

export type Result = { ok: true } | { ok: false; error: string };

const schema = z.object({
  user_id: z.uuid(),
  stage_pref: z.enum(["primary", "intermediate", "secondary"]).nullable(),
  committees: z.array(z.enum(["development", "educational", "events", "sports", "food", "logistics", "motivation", "media", "improvement"])).max(9),
  rating: z.enum(["أ", "ب", "ج", "د"]).nullable(),
  notes: z.string().trim().max(1000),
});

/** مدير المشاريع: ملف المشرف في الدليل (المرحلة واللجان المفضلة والتقييم) */
export async function saveSupervisorProfile(input: z.input<typeof schema>): Promise<Result> {
  const d = schema.safeParse(input);
  if (!d.success) return { ok: false, error: "بيانات غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("supervisor_profiles")
    .upsert({ ...d.data, notes: d.data.notes || null }, { onConflict: "user_id" });
  if (error) return { ok: false, error: "لا تملك تعديل الدليل" };
  revalidatePath("/people");
  return { ok: true };
}

const accessSchema = z.object({
  grantee_id: z.uuid(),
  scope: z.enum(["all", "section", "stage", "committee", "person"]),
  section: z.enum(["boys", "girls"]).nullable(),
  stage_level: z.enum(["primary", "intermediate", "secondary"]).nullable(),
  committee: z.enum(["development", "educational", "events", "sports", "food", "logistics", "motivation", "media", "improvement"]).nullable(),
  person_ids: z.array(z.uuid()).max(200),
});

/** مدير المشاريع: يمنح شخصاً رؤية تقييمات المشرفين بنطاق */
export async function grantEvalAccess(input: z.input<typeof accessSchema>): Promise<Result> {
  const d = accessSchema.safeParse(input);
  if (!d.success) return { ok: false, error: "بيانات غير صالحة" };
  const { grantee_id, scope, section, stage_level, committee, person_ids } = d.data;
  if (scope === "section" && !section) return { ok: false, error: "اختر القسم" };
  if (scope === "stage" && !stage_level) return { ok: false, error: "اختر المرحلة" };
  if (scope === "committee" && !committee) return { ok: false, error: "اختر اللجنة" };
  const people = person_ids.filter((p) => p !== grantee_id);
  if (scope === "person" && people.length === 0) return { ok: false, error: "اختر المشرفين" };
  const base = { grantee_id, scope, section: null, stage_level: null, committee: null, person_id: null } as Record<string, string | null>;
  const rows: Record<string, string | null>[] =
    scope === "person" ? people.map((person_id) => ({ ...base, person_id }))
    : [{ ...base, section: scope === "section" ? section : null, stage_level: scope === "stage" ? stage_level : null, committee: scope === "committee" ? committee : null }];
  const supabase = await createClient();
  for (const row of rows) {
    const { error } = await supabase.from("eval_access").insert(row);
    // المكرر ممنوح مسبقاً فيُتجاوز
    if (error && error.code !== "23505") return { ok: false, error: "تعذّر الحفظ. المنح لمدير المشاريع بحسابه" };
  }
  revalidatePath("/people");
  return { ok: true };
}

export async function revokeEvalAccess(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "بيانات غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.from("eval_access").delete().eq("id", id);
  if (error) return { ok: false, error: "تعذّر السحب" };
  revalidatePath("/people");
  return { ok: true };
}

/** فتح البيانات الحساسة لمشرف: القاعدة تتحقق من الصلاحية وتسجّل الفتح باسمك */
export async function openSensitive(userId: string): Promise<{ ok: true; data: Sensitive } | { ok: false; error: string }> {
  if (!z.uuid().safeParse(userId).success) return { ok: false, error: "بيانات غير صالحة" };
  const data = await readSensitive(await createClient(), userId);
  if (!data) return { ok: false, error: "لا تملك عرض هذه البيانات" };
  return { ok: true, data };
}
