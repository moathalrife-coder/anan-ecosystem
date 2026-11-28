"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { PLAN_PARTS } from "@/lib/plans";
import type { Committee } from "@/lib/team";

export type Result = { ok: true } | { ok: false; error: string };

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) ? m : fallback;
}

const committee = z.enum(["development", "educational", "events", "sports", "food", "logistics", "motivation", "media", "improvement"]);

const itemSchema = z.object({
  project: z.uuid(),
  committee,
  part: z.string().max(40),
  item: z.uuid().nullable(),
  title: z.string().trim().min(2, "اكتب عنواناً للعنصر").max(200),
  meeting: z.uuid().nullable(),
  data: z.record(z.string(), z.string().max(4000)),
});

function done(project: string, c: string) {
  revalidatePath(`/projects/${project}/committees/${c}`);
  revalidatePath(`/projects/${project}`, "layout");
  return { ok: true } as const;
}

export async function savePlanItem(input: z.input<typeof itemSchema>): Promise<Result> {
  const d = itemSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const v = d.data;
  const def = PLAN_PARTS[v.committee as Committee].find((p) => p.key === v.part);
  if (!def) return { ok: false, error: "جزء غير معروف" };
  // نحفظ الحقول المعرّفة فقط، ونتجاهل الفارغ
  const data: Record<string, string> = {};
  for (const f of def.fields) {
    const val = (v.data[f.key] ?? "").trim();
    if (!val) continue;
    if (f.type === "number" && !/^\d+(\.\d+)?$/.test(val)) return { ok: false, error: `«${f.label}» رقم` };
    if (f.type === "select" && !f.options.includes(val)) return { ok: false, error: `اختر «${f.label}» من القائمة` };
    if (f.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(val)) return { ok: false, error: `«${f.label}» تاريخ` };
    data[f.key] = val;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_plan_item", {
    p_project: v.project, p_committee: v.committee, p_part: v.part, p_item: v.item,
    p_title: v.title, p_meeting: def.meeting ? v.meeting : null, p_data: data,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ العنصر") };
  return done(v.project, v.committee);
}

export async function deletePlanItem(project: string, c: string, item: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_plan_item", { p_item: item });
  if (error) return { ok: false, error: dbError(error, "تعذّر حذف العنصر") };
  return done(project, c);
}

export async function submitParts(project: string, c: string, parts: string[], note: string): Promise<Result> {
  const p = committee.safeParse(c);
  if (!p.success || parts.length === 0) return { ok: false, error: "اختر جزءاً مكتملاً واحداً على الأقل" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_plan_parts", {
    p_project: project, p_committee: p.data, p_parts: parts, p_note: note.trim().slice(0, 1000) || null,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر رفع الخطة") };
  return done(project, c);
}

export async function decidePart(project: string, c: string, part: string, decision: "approve" | "return", note: string): Promise<Result> {
  const p = committee.safeParse(c);
  if (!p.success) return { ok: false, error: "لجنة غير معروفة" };
  if (decision === "return" && note.trim().length < 3) return { ok: false, error: "اكتب سبب الإعادة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_plan_part", {
    p_project: project, p_committee: p.data, p_part: part, p_decision: decision, p_note: note.trim().slice(0, 1000) || null,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر تسجيل القرار") };
  return done(project, c);
}
