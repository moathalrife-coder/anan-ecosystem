"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type Result = { ok: true; id?: string } | { ok: false; error: string };

const MAX_FILE = 10 * 1024 * 1024;

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}

const line = z.object({
  name: z.string().trim().min(1),
  group: z.enum(["committee", "type", "general"]),
  note: z.string().trim().max(200).optional(),
  amount: z.number().min(0).max(10_000_000),
});

const schema = z.object({
  id: z.uuid().optional(),
  section: z.enum(["boys", "girls"]),
  stage_level: z.enum(["primary", "intermediate", "secondary"]),
  type_id: z.uuid().nullable(),
  name: z.string().trim().min(2, "اكتب اسم المشروع"),
  starts_on: z.iso.date().nullable(),
  ends_on: z.iso.date().nullable(),
  meetings_count: z.number().int().min(0).max(200).nullable(),
  target_count: z.number().int().min(0).max(5000).nullable(),
  weekly_assignments: z.boolean(),
  idea: z.string().trim().max(2000).nullable(),
  goals: z.string().trim().max(2000).nullable(),
  budget: z.array(line).max(40),
});

export async function saveProposal(input: z.input<typeof schema>): Promise<Result> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "بيانات غير مكتملة" };
  const { id, ...row } = parsed.data;
  if (row.starts_on && row.ends_on && row.ends_on < row.starts_on) return { ok: false, error: "تاريخ النهاية قبل البداية" };
  const supabase = await createClient();
  if (id) {
    const { error, count } = await supabase.from("proposals").update(row, { count: "exact" }).eq("id", id);
    if (error || !count) return { ok: false, error: dbError(error, "لا يمكن تعديل المقترح الآن") };
    revalidatePath(`/projects/proposals/${id}`);
    return { ok: true, id };
  }
  // كاتب المقترح وحالته تضبطهما القاعدة. المعرّف يُولَّد هنا لأن قراءة الصف بعد إدخاله
  // في الأمر نفسه تمنعها قاعدة القراءة (لا ترى الصف الجديد قبل اكتمال الأمر).
  const newId = crypto.randomUUID();
  const { error } = await supabase.from("proposals").insert({ id: newId, ...row });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ المقترح") };
  revalidatePath("/projects");
  return { ok: true, id: newId };
}

export async function submitProposal(id: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_proposal", { p_id: id });
  if (error) return { ok: false, error: dbError(error, "تعذّر إرسال المقترح") };
  revalidatePath("/projects", "layout");
  return { ok: true, id };
}

export async function deleteDraft(id: string) {
  const supabase = await createClient();
  await supabase.from("proposals").delete().eq("id", id);
  revalidatePath("/projects");
  redirect("/projects");
}

export async function uploadAttachment(formData: FormData): Promise<Result> {
  const id = String(formData.get("id") ?? "");
  const file = formData.get("file");
  if (!/^[0-9a-f-]{36}$/i.test(id) || !(file instanceof File) || file.size === 0) return { ok: false, error: "اختر ملفاً" };
  if (file.size > MAX_FILE) return { ok: false, error: "حجم الملف أكبر من 10 ميغابايت" };
  const supabase = await createClient();
  const { data: p } = await supabase.from("proposals").select("attachments").eq("id", id).maybeSingle();
  if (!p) return { ok: false, error: "المقترح غير موجود" };
  const safe = file.name.replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(-80);
  const path = `proposals/${id}/${crypto.randomUUID()}-${safe}`;
  const up = await supabase.storage.from("project-files").upload(path, file, { contentType: file.type || undefined });
  if (up.error) return { ok: false, error: "تعذّر رفع الملف" };
  const list = [...((p.attachments as { name: string; path: string }[]) ?? []), { name: file.name, path }];
  const { error } = await supabase.from("proposals").update({ attachments: list }).eq("id", id);
  if (error) return { ok: false, error: "تعذّر حفظ المرفق" };
  revalidatePath(`/projects/proposals/${id}`);
  return { ok: true };
}

export async function removeAttachment(id: string, path: string): Promise<Result> {
  const supabase = await createClient();
  const { data: p } = await supabase.from("proposals").select("attachments").eq("id", id).maybeSingle();
  if (!p) return { ok: false, error: "المقترح غير موجود" };
  const list = ((p.attachments as { name: string; path: string }[]) ?? []).filter((a) => a.path !== path);
  const { error, count } = await supabase.from("proposals").update({ attachments: list }, { count: "exact" }).eq("id", id);
  if (error || !count) return { ok: false, error: "تعذّر حذف المرفق" };
  revalidatePath(`/projects/proposals/${id}`);
  return { ok: true };
}

const decisionSchema = z.object({
  id: z.uuid(),
  card: z.enum(["ok", "back", "no"]),
  budget: z.enum(["ok", "back", "no"]),
  cardNote: z.string().trim().max(1000),
  budgetNote: z.string().trim().max(1000),
});

export async function decideProposal(input: z.input<typeof decisionSchema>): Promise<Result> {
  const d = decisionSchema.safeParse(input);
  if (!d.success) return { ok: false, error: "قرار غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_proposal", {
    p_id: d.data.id,
    p_card: d.data.card,
    p_budget: d.data.budget,
    p_card_note: d.data.cardNote,
    p_budget_note: d.data.budgetNote,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ القرار") };
  revalidatePath("/projects", "layout");
  return { ok: true };
}

export async function commissionProposal(id: string, leaderId: string, note: string): Promise<Result> {
  if (!/^[0-9a-f-]{36}$/i.test(leaderId)) return { ok: false, error: "اختر قائد المشروع" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("commission_proposal", { p_id: id, p_leader: leaderId, p_note: note || null });
  if (error || !data) return { ok: false, error: dbError(error, "تعذّر التعميد") };
  revalidatePath("/projects", "layout");
  redirect(`/projects/${data as string}`);
}
