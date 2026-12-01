"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type Result = { ok: true } | { ok: false; error: string };

const MAX_FILE = 10 * 1024 * 1024;
const uuid = z.uuid();

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}

function refresh(projectId: string) {
  revalidatePath(`/projects/${projectId}`, "layout");
}

/** تأكيد متطلب يدوي بإرفاق ملف و/أو ملاحظة */
export async function confirmRequirement(formData: FormData): Promise<Result> {
  const projectId = String(formData.get("project") ?? "");
  const reqId = String(formData.get("req") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000);
  const file = formData.get("file");
  if (!uuid.safeParse(projectId).success || !uuid.safeParse(reqId).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  let path: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE) return { ok: false, error: "حجم الملف أكبر من 10 ميغابايت" };
    const safe = file.name.replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(-80);
    path = `projects/${projectId}/requirements/${reqId}/${crypto.randomUUID()}-${safe}`;
    const up = await supabase.storage.from("project-files").upload(path, file, { contentType: file.type || undefined });
    if (up.error) return { ok: false, error: "تعذّر رفع الملف" };
  }
  if (!path && note.length < 3) return { ok: false, error: "أرفق ما يثبت المتطلب أو اكتب ملاحظة" };
  const { error } = await supabase.rpc("confirm_requirement", { p_req: reqId, p_note: note, p_path: path ?? "" });
  if (error) return { ok: false, error: dbError(error, "تعذّر تأكيد المتطلب") };
  refresh(projectId);
  return { ok: true };
}

export async function unconfirmRequirement(projectId: string, reqId: string): Promise<Result> {
  if (!uuid.safeParse(reqId).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("unconfirm_requirement", { p_req: reqId });
  if (error) return { ok: false, error: dbError(error, "تعذّر التراجع") };
  refresh(projectId);
  return { ok: true };
}

const advanceSchema = z.object({
  project: z.uuid(),
  note: z.string().trim().max(1000),
  exceptions: z.array(z.object({ requirement_id: z.uuid(), reason: z.string().trim().min(3, "اكتب سبب كل استثناء").max(500) })).max(50),
});

export async function requestAdvance(input: z.input<typeof advanceSchema>): Promise<Result> {
  const d = advanceSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير مكتملة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_phase_advance", {
    p_project: d.data.project,
    p_note: d.data.note,
    p_exceptions: d.data.exceptions,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر إرسال الطلب") };
  refresh(d.data.project);
  return { ok: true };
}

export async function decideAdvance(projectId: string, transitionId: string, approve: boolean, note: string): Promise<Result> {
  if (!uuid.safeParse(transitionId).success) return { ok: false, error: "طلب غير صالح" };
  if (!approve && note.trim().length < 3) return { ok: false, error: "اكتب سبب الإعادة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_phase_advance", { p_transition: transitionId, p_approve: approve, p_note: note.trim().slice(0, 1000) });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ القرار") };
  refresh(projectId);
  return { ok: true };
}

const reqSchema = z.object({
  project: z.uuid(),
  phase: z.number().int().min(1).max(6),
  title: z.string().trim().min(3, "اكتب عنوان المتطلب").max(200),
  owner_label: z.string().trim().min(2, "اكتب المسؤول عنه").max(80),
  description: z.string().trim().max(500),
});

/** مدير المشاريع: متطلب إضافي لهذا المشروع فقط (القالب العام من الإعدادات) */
export async function addProjectRequirement(input: z.input<typeof reqSchema>): Promise<Result> {
  const d = reqSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير مكتملة" };
  const supabase = await createClient();
  const { project, description, ...row } = d.data;
  const { error } = await supabase.from("project_requirements").insert({
    ...row,
    project_id: project,
    description: description || null,
    mode: "manual",
    sort: 100,
  });
  if (error) return { ok: false, error: dbError(error, "لا تملك تعديل متطلبات هذا المشروع") };
  refresh(project);
  return { ok: true };
}

export async function deleteProjectRequirement(projectId: string, reqId: string): Promise<Result> {
  if (!uuid.safeParse(reqId).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error, count } = await supabase.from("project_requirements").delete({ count: "exact" }).eq("id", reqId);
  if (error || !count) return { ok: false, error: dbError(error, "لا تملك حذف هذا المتطلب") };
  refresh(projectId);
  return { ok: true };
}
