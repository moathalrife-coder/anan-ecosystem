"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type Result = { ok: true } | { ok: false; error: string };

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}

/** الاحتياجات والتصاميم تظهر في صفحة اللجنة والمشروع والصفحة العامة */
function refresh(project?: string) {
  revalidatePath("/needs");
  if (project) revalidatePath(`/projects/${project}`, "layout");
  return { ok: true } as const;
}

const committee = z.enum(["development", "educational", "events", "sports", "food", "logistics", "motivation", "media", "improvement"]);
const uuidOrNull = z.uuid().nullable();

const needSchema = z.object({
  project: z.uuid(),
  committee,
  title: z.string().trim().max(120),
  qty: z.coerce.number().int("العدد رقم صحيح").min(1, "اكتب العدد").max(10000),
  unit: z.string().trim().max(30),
  meeting: uuidOrNull,
  note: z.string().trim().max(500),
  source: z.enum(["warehouse", "purchase", "lend"]),
  whItem: uuidOrNull,
});

export async function requestNeed(input: z.input<typeof needSchema>): Promise<Result> {
  const d = needSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const v = d.data;
  if (v.source !== "warehouse" && v.title.length < 2) return { ok: false, error: "اكتب الصنف" };
  if (v.source === "warehouse" && !v.whItem) return { ok: false, error: "اختر الصنف من المستودع" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_need", {
    p_project: v.project, p_committee: v.committee, p_title: v.title, p_qty: v.qty, p_unit: v.unit,
    p_meeting: v.meeting, p_note: v.note, p_source: v.source, p_wh_item: v.whItem,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر إرسال الطلب") };
  return refresh(v.project);
}

const actionSchema = z.enum(["reserve", "buy", "bought", "lend", "reject", "deliver", "return"]);

export async function processNeed(project: string, need: string, action: string, cost: string, note: string, whItem: string | null): Promise<Result> {
  const a = actionSchema.safeParse(action);
  if (!a.success || !z.uuid().safeParse(need).success) return { ok: false, error: "طلب غير صالح" };
  let c: number | null = null;
  if (a.data === "bought") {
    const p = z.coerce.number().min(0, "اكتب التكلفة").max(1000000).safeParse(cost);
    if (!p.success || cost.trim() === "") return { ok: false, error: "اكتب التكلفة بالأرقام" };
    c = p.data;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("process_need", {
    p_need: need, p_action: a.data, p_cost: c, p_note: note.trim().slice(0, 500) || null, p_wh_item: whItem,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر التنفيذ") };
  return refresh(project);
}

export async function cancelNeed(project: string, need: string): Promise<Result> {
  if (!z.uuid().safeParse(need).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_need", { p_need: need });
  if (error) return { ok: false, error: dbError(error, "تعذّر الإلغاء") };
  return refresh(project);
}

const itemSchema = z.object({
  id: uuidOrNull,
  name: z.string().trim().min(2, "اكتب اسم الصنف").max(120),
  unit: z.string().trim().max(30),
  location: z.string().trim().max(100),
  qty: z.coerce.number().int("الكمية رقم صحيح").min(0, "الكمية لا تقل عن صفر").max(100000),
  notes: z.string().trim().max(500),
  active: z.boolean(),
});

export async function saveWarehouseItem(input: z.input<typeof itemSchema>): Promise<Result> {
  const d = itemSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const v = d.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_warehouse_item", {
    p_id: v.id, p_name: v.name, p_unit: v.unit, p_location: v.location, p_qty: v.qty, p_notes: v.notes, p_active: v.active,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ الصنف") };
  revalidatePath("/", "layout");
  return { ok: true };
}

// ---------------------------------------------------------------- التصميم
const designSchema = z.object({
  project: z.uuid(),
  committee,
  title: z.string().trim().min(2, "اكتب عنوان التصميم").max(150),
  kind: z.string().trim().min(2, "اختر نوع التصميم").max(40),
  meeting: uuidOrNull,
  size: z.string().trim().max(60),
  due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  printed: z.boolean(),
  copies: z.string().trim(),
  material: z.string().trim().max(40),
  printer: z.string().trim().max(60),
  details: z.string().trim().max(3000),
});

export async function requestDesign(input: z.input<typeof designSchema>): Promise<Result> {
  const d = designSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const v = d.data;
  const copies = v.printed ? Number(v.copies) : null;
  if (v.printed && (!Number.isInteger(copies) || copies! < 1)) return { ok: false, error: "اكتب عدد النسخ المطبوعة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_design", {
    p_project: v.project, p_committee: v.committee, p_title: v.title, p_kind: v.kind, p_meeting: v.meeting, p_size: v.size,
    p_due: v.due, p_printed: v.printed, p_copies: copies, p_material: v.material, p_printer: v.printer, p_details: v.details,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر إرسال الطلب") };
  return refresh(v.project);
}

export async function setDesignStatus(project: string, req: string, status: number, note: string): Promise<Result> {
  if (!z.uuid().safeParse(req).success || !Number.isInteger(status) || status < 0 || status > 5) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_design_status", { p_req: req, p_status: status, p_note: note.trim().slice(0, 2000) || null });
  if (error) return { ok: false, error: dbError(error, "تعذّر تحديث الحالة") };
  return refresh(project);
}

export async function addDesignNote(project: string, req: string, body: string): Promise<Result> {
  if (!z.uuid().safeParse(req).success) return { ok: false, error: "طلب غير صالح" };
  if (body.trim().length < 2) return { ok: false, error: "اكتب الملاحظة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_design_note", { p_req: req, p_body: body.trim().slice(0, 2000) });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ الملاحظة") };
  return refresh(project);
}

const MAX_FILE = 25 * 1024 * 1024;

/** ماي اي ترفع نسخة: الملف إلى مجلد الطلب ثم يُسجَّل في سجله */
export async function uploadDesignFile(formData: FormData): Promise<Result> {
  const project = String(formData.get("project") ?? "");
  const req = String(formData.get("req") ?? "");
  const file = formData.get("file");
  if (!z.uuid().safeParse(project).success || !z.uuid().safeParse(req).success) return { ok: false, error: "طلب غير صالح" };
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "اختر الملف" };
  if (file.size > MAX_FILE) return { ok: false, error: "حجم الملف أكبر من 25 ميغابايت" };
  if (file.type && !(file.type.startsWith("image/") || file.type === "application/pdf")) return { ok: false, error: "المطلوب صورة أو ملف PDF" };
  const supabase = await createClient();
  const safe = file.name.replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(-80);
  const path = `projects/${project}/designs/${req}/${crypto.randomUUID()}-${safe}`;
  const up = await supabase.storage.from("project-files").upload(path, file, { contentType: file.type || undefined });
  if (up.error) return { ok: false, error: "تعذّر رفع الملف" };
  const { error } = await supabase.rpc("add_design_file", { p_req: req, p_path: path, p_name: file.name.slice(0, 200) });
  if (error) return { ok: false, error: dbError(error, "تعذّر تسجيل النسخة") };
  return refresh(project);
}

export async function cancelDesign(project: string, req: string): Promise<Result> {
  if (!z.uuid().safeParse(req).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_design", { p_req: req });
  if (error) return { ok: false, error: dbError(error, "تعذّر الإلغاء") };
  return refresh(project);
}
