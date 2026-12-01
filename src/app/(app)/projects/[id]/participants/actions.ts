"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type Result = { ok: true } | { ok: false; error: string };
type R<T> = { ok: true; data: T } | { ok: false; error: string };

const uuid = z.uuid();

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}
const refresh = (projectId: string) => revalidatePath(`/projects/${projectId}`, "layout");

const opt = (n: number) => z.string().trim().max(n).optional().default("");
const personSchema = z.object({
  id: z.uuid().nullable(),
  project: z.uuid(),
  name: z.string().trim().min(2, "اكتب اسم المشارك").max(120),
  age: z.number().int().min(3, "العمر غير صحيح").max(30, "العمر غير صحيح").nullable(),
  guardian_name: opt(120),
  guardian_phone: opt(20),
  pay: z.enum(["paid", "pending", "grant"]),
  discount: z.enum(["full_grant", "siblings", "special"]).nullable(),
  discount_note: opt(200),
  diet: opt(200),
  group: z.uuid().nullable(),
  health: z.object({ condition: opt(300), allergy: opt(300), meds: opt(300), emergency: opt(120) }).nullable(),
});

export async function saveParticipant(input: z.input<typeof personSchema>): Promise<Result> {
  const d = personSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير مكتملة" };
  const x = d.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_participant", {
    p_id: x.id, p_project: x.project, p_name: x.name, p_age: x.age, p_guardian_name: x.guardian_name,
    p_guardian_phone: x.guardian_phone, p_pay: x.pay, p_discount: x.discount, p_discount_note: x.discount_note,
    p_diet: x.diet, p_group: x.group, p_health: x.health,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ المشارك") };
  refresh(x.project);
  return { ok: true };
}

const rowSchema = z.object({
  name: z.string().max(200), age: opt(10), guardian_name: opt(200), guardian_phone: opt(40), pay: opt(10),
  diet: opt(300), condition: opt(400), allergy: opt(400), meds: opt(400), emergency: opt(200),
});

export async function importParticipants(projectId: string, rows: z.input<typeof rowSchema>[]): Promise<R<{ added: number; review: number; skipped: number; groups: number }>> {
  if (!uuid.safeParse(projectId).success) return { ok: false, error: "طلب غير صالح" };
  const d = z.array(rowSchema).min(1, "الملف فارغ").max(1000, "الحد ألف صف في الملف الواحد").safeParse(rows);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "ملف غير صالح" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_participants", { p_project: projectId, p_rows: d.data });
  if (error) return { ok: false, error: dbError(error, "تعذّر الاستيراد") };
  const { count } = await supabase.from("project_groups").select("id", { count: "exact", head: true }).eq("project_id", projectId);
  refresh(projectId);
  return { ok: true, data: { ...(data as { added: number; review: number; skipped: number }), groups: count ?? 0 } };
}

export async function resolveParticipant(projectId: string, id: string, action: "keep" | "drop"): Promise<Result> {
  if (!uuid.safeParse(id).success || !["keep", "drop"].includes(action)) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_participant", { p_id: id, p_action: action });
  if (error) return { ok: false, error: dbError(error, "تعذّر الحفظ") };
  refresh(projectId);
  return { ok: true };
}

const wdSchema = z.object({
  project: z.uuid(), id: z.uuid(),
  reason: z.string().trim().min(2, "اختر سبب الانسحاب").max(200),
  refund: z.enum(["refund", "none", "unpaid"]),
  amount: z.number().positive().max(100000).nullable(),
  method: z.enum(["store", "bank"]).nullable(),
  seat: z.enum(["waitlist", "vacant"]),
});

export async function withdrawParticipant(input: z.input<typeof wdSchema>): Promise<Result> {
  const d = wdSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير مكتملة" };
  const x = d.data;
  if (x.refund === "refund" && (!x.amount || !x.method)) return { ok: false, error: "اكتب مبلغ الاسترداد وطريقته" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_participant", {
    p_id: x.id, p_reason: x.reason, p_refund: x.refund, p_amount: x.amount, p_method: x.method, p_seat: x.seat,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر تسجيل الانسحاب") };
  refresh(x.project);
  return { ok: true };
}

async function simple(projectId: string, fn: string, args: Record<string, unknown>, fallback: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, error: dbError(error, fallback) };
  refresh(projectId);
  return { ok: true };
}

export async function restoreParticipant(projectId: string, id: string) {
  if (!uuid.safeParse(id).success) return { ok: false, error: "طلب غير صالح" } as Result;
  return simple(projectId, "restore_participant", { p_id: id }, "تعذّر التراجع");
}
export async function deleteParticipant(projectId: string, id: string) {
  if (!uuid.safeParse(id).success) return { ok: false, error: "طلب غير صالح" } as Result;
  return simple(projectId, "delete_participant", { p_id: id }, "تعذّر الحذف");
}
export async function moveParticipant(projectId: string, id: string, group: string | null) {
  if (!uuid.safeParse(id).success || (group && !uuid.safeParse(group).success)) return { ok: false, error: "طلب غير صالح" } as Result;
  return simple(projectId, "move_participant", { p_id: id, p_group: group }, "تعذّر النقل");
}
export async function saveGroup(projectId: string, id: string | null, name: string, supervisor: string | null) {
  if ((id && !uuid.safeParse(id).success) || (supervisor && !uuid.safeParse(supervisor).success)) return { ok: false, error: "طلب غير صالح" } as Result;
  const n = name.trim().slice(0, 60);
  if (!n) return { ok: false, error: "اكتب اسم المجموعة" } as Result;
  return simple(projectId, "save_group", { p_id: id, p_project: projectId, p_name: n, p_supervisor: supervisor }, "تعذّر حفظ المجموعة");
}
export async function deleteGroup(projectId: string, id: string) {
  if (!uuid.safeParse(id).success) return { ok: false, error: "طلب غير صالح" } as Result;
  return simple(projectId, "delete_group", { p_id: id }, "تعذّر حذف المجموعة");
}
export async function applyGroups(projectId: string, plan: string[][]) {
  const d = z.array(z.array(z.uuid()).max(2000)).min(1).max(40).safeParse(plan);
  if (!uuid.safeParse(projectId).success || !d.success) return { ok: false, error: "توزيع غير صالح" } as Result;
  return simple(projectId, "apply_groups", { p_project: projectId, p_plan: d.data }, "تعذّر التوزيع");
}

export type HistoryRow = { project_id: string; project_name: string; group_name: string | null; status: string; created_at: string };

export async function participantHistory(id: string): Promise<R<HistoryRow[]>> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("participant_history", { p_id: id });
  if (error) return { ok: false, error: dbError(error, "تعذّر جلب السجل") };
  return { ok: true, data: (data ?? []) as HistoryRow[] };
}
