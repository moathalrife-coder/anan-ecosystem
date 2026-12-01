"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { ElKey } from "@/lib/marketing";
import { getMarketing } from "@/lib/data/card";
import { fmtTime } from "@/lib/schedule";

export type Result = { ok: true } | { ok: false; error: string };
type R<T> = { ok: true; data: T } | { ok: false; error: string };

const MAX_FILE = 20 * 1024 * 1024;
const MAX_PHOTO = 5 * 1024 * 1024;
const uuid = z.uuid();

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}
const refresh = (projectId: string) => revalidatePath(`/projects/${projectId}`, "layout");
const safeName = (n: string) => n.replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(-80);

// ---------------------------------------------------------------- الملف التسويقي
const KEYS = ["name", "goals", "acts", "guests", "visits", "dest", "team", "reg", "extras"] as const;

export async function saveMarketing(project: string, key: ElKey, value: unknown): Promise<R<{ missing: ElKey[] }>> {
  if (!uuid.safeParse(project).success || !(KEYS as readonly string[]).includes(key)) return { ok: false, error: "طلب غير صالح" };
  if (key === "reg" && value && typeof value === "object") {
    const v = value as Record<string, unknown>;
    const bad = (["price", "old_price", "seats"] as const).find((k) => typeof v[k] === "string" && v[k] !== "" && !/^\d+(\.\d+)?$/.test(v[k] as string));
    if (bad) return { ok: false, error: bad === "seats" ? "اكتب عدد المقاعد أرقاماً" : "اكتب السعر أرقاماً فقط" };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_marketing", { p_project: project, p_key: key, p_value: value });
  if (error) return { ok: false, error: dbError(error, "تعذّر الحفظ") };
  refresh(project);
  return { ok: true, data: data as { missing: ElKey[] } };
}

/** صورة لضيف أو زيارة أو عضو طاقم: تُرفع وتُعاد مسارها ليُحفظ مع العنصر */
export async function uploadMarketingPhoto(formData: FormData): Promise<R<{ path: string; url: string }>> {
  const project = String(formData.get("project") ?? "");
  const file = formData.get("file");
  if (!uuid.safeParse(project).success || !(file instanceof File) || file.size === 0) return { ok: false, error: "اختر صورة" };
  if (!/^image\//.test(file.type)) return { ok: false, error: "الملف ليس صورة" };
  if (file.size > MAX_PHOTO) return { ok: false, error: "حجم الصورة أكبر من 5 ميغابايت" };
  const supabase = await createClient();
  const path = `projects/${project}/marketing/${crypto.randomUUID()}-${safeName(file.name)}`;
  const up = await supabase.storage.from("project-files").upload(path, file, { contentType: file.type });
  if (up.error) return { ok: false, error: "تعذّر رفع الصورة" };
  const { data } = await supabase.storage.from("project-files").createSignedUrl(path, 3600);
  return { ok: true, data: { path, url: data?.signedUrl ?? "" } };
}

/** نص طلب التصميم لماي اي: كل بيانات الملف، وروابط الصور صالحة 30 يوماً */
async function marketingBrief(project: string) {
  const supabase = await createClient();
  const [{ data: pr }, { file, org }, { data: meetings }] = await Promise.all([
    supabase.from("projects").select("name").eq("id", project).maybeSingle(),
    getMarketing(project),
    supabase.from("meetings").select("meeting_date, start_min").eq("project_id", project).order("meeting_date"),
  ]);
  const ids = file.team.map((t) => t.user_id);
  const { data: ppl } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const nm = Object.fromEntries((ppl ?? []).map((x) => [x.id, x.full_name as string]));
  const paths = [...file.guests.map((g) => g.photo), ...file.visits.map((v) => v.photo), ...file.team.map((t) => t.photo), file.destination?.photo ?? null]
    .filter((x): x is string => !!x);
  const signed = paths.length ? (await supabase.storage.from("project-files").createSignedUrls(paths, 30 * 86400)).data ?? [] : [];
  const link = Object.fromEntries(signed.map((x) => [x.path, x.signedUrl]));
  const ph = (x: string | null) => (x && link[x] ? `\n  صورة: ${link[x]}` : "");
  const out: string[] = [`الملف التسويقي: ${pr?.name ?? ""}`, `العبارة: ${file.tagline ?? ""}`];
  if (file.goals.length) out.push("الأهداف:", ...file.goals.map((g) => `- ${g}`));
  if (file.activities.length) out.push(`الفقرات الرئيسية: ${file.activities.join("، ")}`);
  if (meetings?.length) out.push(`المواعيد: ${meetings.map((m, i) => `اللقاء ${i + 1} ${m.meeting_date} ${fmtTime(m.start_min)}`).join(" · ")}`);
  if (file.destination?.city) out.push(`الوجهة: ${file.destination.city} — ${file.destination.note ?? ""}${ph(file.destination.photo)}`);
  if (file.guests.length) out.push("الضيوف:", ...file.guests.map((g) => `- ${g.name}: ${g.bio ?? ""}${ph(g.photo)}`));
  if (file.visits.length) out.push("الزيارات:", ...file.visits.map((v) => `- ${v.name}${v.note ? `: ${v.note}` : ""}${ph(v.photo)}`));
  if (file.team.length) out.push("الطاقم:", ...file.team.map((t) => `- ${nm[t.user_id] ?? ""} (${t.role ?? ""}): ${t.bio ?? ""}${ph(t.photo)}`));
  out.push(`السعر: ${file.price ?? ""} ر.س${file.old_price ? ` بدل ${file.old_price} حتى ${file.discount_until ?? ""}` : ""}`);
  out.push(`التسجيل: من ${file.reg_from ?? ""} إلى ${file.reg_to ?? ""}${file.seats ? ` · ${file.seats} مقعداً` : ""}`);
  const store = file.store_url ?? org.store_url;
  if (store) out.push(`رابط المتجر (لرمز QR): ${store}`);
  if (file.extras.length) out.push("إضافات:", ...file.extras.map((x) => `- ${x.title}${x.kind ? ` (${x.kind})` : ""}`));
  out.push(`التواصل: ${[org.contact_phone, ...Object.values(org.socials ?? {})].filter(Boolean).join(" · ")}`);
  out.push("قواعد التصميم: تذييل في كل صفحة بالجوال والحسابات، والصفحة الأخيرة فيها كل بيانات التواصل ورمز QR.");
  return out.join("\n").slice(0, 3000);
}

export async function setMarketingOutput(project: string, mode: "auto" | "designer" | "both"): Promise<Result> {
  if (!uuid.safeParse(project).success || !["auto", "designer", "both"].includes(mode)) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const details = mode === "auto" ? "" : await marketingBrief(project);
  const { error } = await supabase.rpc("set_marketing_output", { p_project: project, p_mode: mode, p_details: details });
  if (error) return { ok: false, error: dbError(error, "تعذّر الإخراج") };
  refresh(project);
  return { ok: true };
}

// ---------------------------------------------------------------- المستندات
const folder = z.enum(["contracts", "letters", "designs", "quotes", "minutes", "reports", "other"]);
const vis = z.enum(["team", "leadership", "leaders"]);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();

async function putDoc(supabase: Awaited<ReturnType<typeof createClient>>, project: string, file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size === 0) return { error: "اختر الملف" } as const;
  if (file.size > MAX_FILE) return { error: "حجم الملف أكبر من 20 ميغابايت" } as const;
  const path = `docs/${project}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const up = await supabase.storage.from("project-files").upload(path, file, { contentType: file.type || undefined });
  if (up.error) return { error: "تعذّر رفع الملف" } as const;
  return { path, name: file.name.slice(0, 200), size: file.size } as const;
}

export async function addDocument(formData: FormData): Promise<Result> {
  const v = z.object({
    project: z.uuid(), folder, vis, name: z.string().trim().min(2, "اكتب اسم المستند").max(150),
    expires: date,
  }).safeParse({
    project: formData.get("project"), folder: formData.get("folder"), vis: formData.get("vis"),
    name: formData.get("name"), expires: formData.get("expires") || null,
  });
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "بيانات غير مكتملة" };
  const supabase = await createClient();
  const f = await putDoc(supabase, v.data.project, formData.get("file"));
  if ("error" in f) return { ok: false, error: f.error! };
  const { error } = await supabase.rpc("add_document", {
    p_project: v.data.project, p_folder: v.data.folder, p_name: v.data.name, p_path: f.path, p_file_name: f.name,
    p_size: f.size, p_vis: v.data.vis, p_expires: v.data.expires,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ المستند") };
  refresh(v.data.project);
  return { ok: true };
}

export async function replaceDocument(formData: FormData): Promise<Result> {
  const project = String(formData.get("project") ?? "");
  const id = String(formData.get("id") ?? "");
  const expires = String(formData.get("expires") ?? "") || null;
  if (!uuid.safeParse(project).success || !uuid.safeParse(id).success || !date.safeParse(expires).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const f = await putDoc(supabase, project, formData.get("file"));
  if ("error" in f) return { ok: false, error: f.error! };
  const { error } = await supabase.rpc("replace_document", { p_id: id, p_path: f.path, p_file_name: f.name, p_size: f.size, p_expires: expires });
  if (error) return { ok: false, error: dbError(error, "تعذّر استبدال الملف") };
  refresh(project);
  return { ok: true };
}

export async function updateDocument(input: { project: string; id: string; folder: string; name: string; vis: string; expires: string | null }): Promise<Result> {
  const v = z.object({ project: z.uuid(), id: z.uuid(), folder, vis, name: z.string().trim().min(2, "اكتب اسم المستند").max(150), expires: date }).safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "بيانات غير مكتملة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_document", {
    p_id: v.data.id, p_folder: v.data.folder, p_name: v.data.name, p_vis: v.data.vis, p_expires: v.data.expires,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر الحفظ") };
  refresh(v.data.project);
  return { ok: true };
}

export async function removeDocument(project: string, id: string, reason: string): Promise<Result> {
  if (!uuid.safeParse(project).success || !uuid.safeParse(id).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_document", { p_id: id, p_reason: reason.trim().slice(0, 500) });
  if (error) return { ok: false, error: dbError(error, "تعذّر الحذف") };
  refresh(project);
  return { ok: true };
}
