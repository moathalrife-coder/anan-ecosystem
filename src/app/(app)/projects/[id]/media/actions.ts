"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isKind } from "@/lib/media";

export type Result<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}
const uuid = /^[0-9a-f-]{36}$/i;
const MAX_FILE = 50 * 1024 * 1024;
const safeName = (n: string) => n.replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(-80);
const refresh = (project: string) => {
  revalidatePath(`/projects/${project}/media`);
  revalidatePath("/media");
};

export type UploadedFile = { path: string; name: string; mime: string; size: number };

/** رفع ملف واحد (صورة أو مقطع أو تصميم) إلى مجلد مواد المشروع؛ يُسجَّل مع دفعته بعد اكتمال الرفع */
export async function uploadMediaFile(formData: FormData): Promise<Result<UploadedFile>> {
  const project = String(formData.get("project") ?? "");
  const file = formData.get("file");
  if (!uuid.test(project) || !(file instanceof File) || file.size === 0) return { ok: false, error: "اختر ملفاً" };
  if (file.size > MAX_FILE) return { ok: false, error: `«${file.name}» أكبر من 50 ميغابايت` };
  if (file.type && !/^(image|video)\/|^application\/pdf$/.test(file.type)) return { ok: false, error: `«${file.name}» ليس صورة ولا مقطعاً ولا PDF` };
  const supabase = await createClient();
  const path = `projects/${project}/media/${crypto.randomUUID()}-${safeName(file.name)}`;
  const up = await supabase.storage.from("project-files").upload(path, file, { contentType: file.type || undefined });
  if (up.error) return { ok: false, error: "تعذّر رفع الملف. تأكد أنك في اللجنة الإعلامية لهذا المشروع." };
  return { ok: true, data: { path, name: file.name.slice(0, 200), mime: file.type, size: file.size } };
}

export async function addMedia(
  project: string,
  input: { meeting: string | null; kind: string; requirement: string | null; caption: string; files: UploadedFile[] },
): Promise<Result<number>> {
  if (!uuid.test(project) || !isKind(input.kind) || !input.files.length) return { ok: false, error: "بيانات الرفع ناقصة" };
  if ((input.meeting && !uuid.test(input.meeting)) || (input.requirement && !uuid.test(input.requirement))) return { ok: false, error: "بيانات الرفع غير صالحة" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("add_media", {
    p_project: project, p_meeting: input.meeting, p_kind: input.kind, p_requirement: input.requirement,
    p_caption: input.caption.trim().slice(0, 300) || null, p_files: input.files,
  });
  if (error) {
    await supabase.storage.from("project-files").remove(input.files.map((f) => f.path));
    return { ok: false, error: dbError(error, "تعذّر حفظ المواد") };
  }
  refresh(project);
  return { ok: true, data: data as number };
}

export async function setFeatured(project: string, id: string, on: boolean): Promise<Result> {
  if (!uuid.test(id)) return { ok: false, error: "مادة غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_media_featured", { p_id: id, p_on: on });
  if (error) return { ok: false, error: dbError(error, "تعذّر الحفظ") };
  refresh(project);
  return { ok: true };
}

export async function removeMedia(project: string, id: string): Promise<Result> {
  if (!uuid.test(id)) return { ok: false, error: "مادة غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_media", { p_id: id });
  if (error) return { ok: false, error: dbError(error, "تعذّر الحذف") };
  refresh(project);
  return { ok: true };
}

export async function remindMedia(project: string, to: "head" | "leader" | "both", body: string): Promise<Result<number>> {
  if (!uuid.test(project)) return { ok: false, error: "مشروع غير صالح" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("remind_media", { p_project: project, p_to: to, p_body: body.trim().slice(0, 500) });
  if (error) return { ok: false, error: dbError(error, "تعذّر إرسال التذكير") };
  return { ok: true, data: data as number };
}
