"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type Result = { ok: true; id?: string } | { ok: false; error: string };

const MAX_FILE = 25 * 1024 * 1024;

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}

function refresh(projectId?: string) {
  if (projectId) revalidatePath(`/projects/${projectId}`, "layout");
  revalidatePath("/tasks");
  revalidatePath("/");
}

const outputType = z.enum(["text", "pdf", "image", "video", "link", "action", "check"]);
const createSchema = z.object({
  project: z.uuid(),
  title: z.string().trim().min(3, "اكتب عنوان المهمة").max(200),
  description: z.string().trim().max(2000),
  committee: z.enum(["development", "educational", "events", "sports", "food", "logistics", "motivation", "media", "improvement"]).nullable(),
  assignee: z.uuid("اختر المسؤول عن المهمة"),
  due: z.iso.date().nullable(),
  outputs: z.array(z.object({ type: outputType, note: z.string().trim().max(200).optional() })).min(1, "حدد مخرج المهمة").max(6),
  action_key: z.string().max(60).nullable(),
  review: z.boolean(),
});

export async function createTask(input: z.input<typeof createSchema>): Promise<Result> {
  const d = createSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير مكتملة" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_task", {
    p_project: d.data.project,
    p_title: d.data.title,
    p_description: d.data.description,
    p_committee: d.data.committee,
    p_assignee: d.data.assignee,
    p_due: d.data.due,
    p_outputs: d.data.outputs.map((o) => (o.note ? o : { type: o.type })),
    p_action_key: d.data.action_key,
    p_review: d.data.review,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر إضافة المهمة") };
  refresh(d.data.project);
  return { ok: true, id: data as string };
}

export async function cancelTask(projectId: string, taskId: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_task", { p_task: taskId });
  if (error) return { ok: false, error: dbError(error, "تعذّر إلغاء المهمة") };
  refresh(projectId);
  return { ok: true };
}

/** التسليم: الملفات تُرفع لمجلد المهمة، ثم تُسجَّل المخرجات في القاعدة */
export async function deliverTask(formData: FormData): Promise<Result> {
  const projectId = String(formData.get("project") ?? "");
  const taskId = String(formData.get("task") ?? "");
  if (!z.uuid().safeParse(projectId).success || !z.uuid().safeParse(taskId).success) return { ok: false, error: "طلب غير صالح" };
  const types = formData.getAll("types").map(String);
  const supabase = await createClient();
  const items: { type: string; value?: string; paths?: string[]; names?: string[] }[] = [];
  for (const t of types) {
    if (!outputType.safeParse(t).success) return { ok: false, error: "مخرج غير معروف" };
    if (t === "pdf" || t === "image" || t === "video") {
      const files = formData.getAll(`file_${t}`).filter((f): f is File => f instanceof File && f.size > 0);
      if (!files.length) return { ok: false, error: "ارفع الملف المطلوب" };
      const paths: string[] = [];
      for (const f of files) {
        if (f.size > MAX_FILE) return { ok: false, error: "حجم الملف أكبر من 25 ميغابايت" };
        if (t === "pdf" && f.type && f.type !== "application/pdf") return { ok: false, error: "المطلوب ملف PDF" };
        if (t === "image" && f.type && !f.type.startsWith("image/")) return { ok: false, error: "المطلوب صورة" };
        if (t === "video" && f.type && !f.type.startsWith("video/")) return { ok: false, error: "المطلوب مقطع فيديو" };
        const safe = f.name.replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(-80);
        const path = `projects/${projectId}/tasks/${taskId}/${crypto.randomUUID()}-${safe}`;
        const up = await supabase.storage.from("project-files").upload(path, f, { contentType: f.type || undefined });
        if (up.error) return { ok: false, error: "تعذّر رفع الملف" };
        paths.push(path);
      }
      items.push({ type: t, paths, names: files.map((f) => f.name) });
    } else {
      items.push({ type: t, value: String(formData.get(`value_${t}`) ?? "").trim().slice(0, 4000) });
    }
  }
  const { error } = await supabase.rpc("deliver_task", { p_task: taskId, p_items: items });
  if (error) return { ok: false, error: dbError(error, "تعذّر التسليم") };
  refresh(projectId);
  return { ok: true };
}

export async function reviewTask(projectId: string, taskId: string, accept: boolean, note: string): Promise<Result> {
  if (!accept && note.trim().length < 3) return { ok: false, error: "اكتب سبب الإعادة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_task", { p_task: taskId, p_accept: accept, p_note: note.trim().slice(0, 1000) });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ المراجعة") };
  refresh(projectId);
  return { ok: true };
}
