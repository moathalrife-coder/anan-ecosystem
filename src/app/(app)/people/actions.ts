"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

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
