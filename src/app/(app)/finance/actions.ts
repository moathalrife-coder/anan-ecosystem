"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type Result = { ok: true } | { ok: false; error: string };

const MAX_FILE = 10 * 1024 * 1024;
const uuid = z.uuid();
const committee = z.enum(["development", "educational", "events", "sports", "food", "logistics", "motivation", "media", "improvement"]);
const money = (msg: string) => z.coerce.number({ error: msg }).min(0, msg).max(10_000_000, "المبلغ كبير جداً");

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}

function refresh(project?: string) {
  revalidatePath("/finance");
  revalidatePath("/");
  if (project) revalidatePath(`/projects/${project}`, "layout");
  return { ok: true } as const;
}

// ---------------------------------------------------------------- البنود

const lineSchema = z.object({
  project: z.uuid(),
  id: uuid.nullable(),
  name: z.string().trim().max(80),
  committee: committee.nullable(),
  planned: money("اكتب المبلغ"),
  note: z.string().trim().max(300),
});

export async function saveBudgetLine(input: z.input<typeof lineSchema>): Promise<Result> {
  const d = lineSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const v = d.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_budget_line", {
    p_project: v.project, p_id: v.id, p_name: v.name, p_committee: v.committee, p_planned: v.planned, p_note: v.note,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ البند") };
  return refresh(v.project);
}

export async function deleteBudgetLine(project: string, id: string): Promise<Result> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_budget_line", { p_id: id });
  if (error) return { ok: false, error: dbError(error, "تعذّر حذف البند") };
  return refresh(project);
}

export async function finalizeBudget(project: string): Promise<Result> {
  if (!uuid.safeParse(project).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("finalize_budget", { p_project: project });
  if (error) return { ok: false, error: dbError(error, "تعذّر اعتماد الميزانية") };
  return refresh(project);
}

// ---------------------------------------------------------------- الفواتير

const invoiceSchema = z.object({
  project: z.uuid(),
  id: uuid.nullable(),
  line: z.uuid({ error: "اختر البند" }),
  vendor: z.string().trim().min(2, "اكتب الجهة").max(120),
  subtotal: money("اكتب المبلغ").refine((n) => n > 0, "اكتب المبلغ"),
  vat: money("الضريبة رقم"),
  kind: z.enum(["tax", "non_tax", "none"]),
  reason: z.string().trim().max(200),
  pay: z.enum(["custody", "personal", "org"]),
  spentOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  note: z.string().trim().max(500),
});

/** رفع فاتورة (أو تصحيح المعادة) مع صورتها */
export async function submitInvoice(formData: FormData): Promise<Result> {
  const get = (k: string) => String(formData.get(k) ?? "");
  const d = invoiceSchema.safeParse({
    project: get("project"), id: get("id") || null, line: get("line"), vendor: get("vendor"), subtotal: get("subtotal"),
    vat: get("vat") || "0", kind: get("kind"), reason: get("reason"), pay: get("pay"), spentOn: get("spent_on") || null, note: get("note"),
  });
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const v = d.data;
  const file = formData.get("file");
  const supabase = await createClient();
  let path: string | null = null;
  let name: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE) return { ok: false, error: "حجم الملف أكبر من 10 ميغابايت" };
    if (!/^(image\/|application\/pdf)/.test(file.type)) return { ok: false, error: "ارفع صورة أو ملف PDF" };
    const safe = file.name.replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(-80);
    path = `projects/${v.project}/invoices/${crypto.randomUUID()}-${safe}`;
    name = file.name.slice(0, 200);
    const up = await supabase.storage.from("project-files").upload(path, file, { contentType: file.type || undefined });
    if (up.error) return { ok: false, error: "تعذّر رفع الصورة" };
  }
  const { error } = await supabase.rpc("submit_invoice", {
    p_id: v.id, p_line: v.line, p_vendor: v.vendor, p_subtotal: v.subtotal, p_vat: v.kind === "tax" ? v.vat : 0, p_kind: v.kind,
    p_no_doc_reason: v.kind === "none" ? v.reason : null, p_pay: v.pay, p_payer: null, p_spent_on: v.spentOn,
    p_file_path: path, p_file_name: name, p_note: v.note,
  });
  if (error) {
    if (path) await supabase.storage.from("project-files").remove([path]);
    return { ok: false, error: dbError(error, "تعذّر رفع الفاتورة") };
  }
  return refresh(v.project);
}

export async function decideInvoice(project: string, id: string, decision: "approve" | "return" | "reject", note: string): Promise<Result> {
  if (!uuid.safeParse(id).success || !["approve", "return", "reject"].includes(decision)) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_invoice", { p_id: id, p_decision: decision, p_note: note.trim().slice(0, 500) || null });
  if (error) return { ok: false, error: dbError(error, "تعذّر تسجيل القرار") };
  return refresh(project);
}

export async function approveInvoices(ids: string[]): Promise<Result & { count?: number }> {
  const list = z.array(z.uuid()).min(1, "اختر فاتورة").max(300).safeParse(ids);
  if (!list.success) return { ok: false, error: list.error.issues[0]?.message ?? "طلب غير صالح" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("approve_invoices", { p_ids: list.data });
  if (error) return { ok: false, error: dbError(error, "تعذّر الاعتماد") };
  revalidatePath("/projects", "layout");
  return { ...refresh(), count: Number(data ?? 0) };
}

export async function cancelInvoice(project: string, id: string): Promise<Result> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_invoice", { p_id: id });
  if (error) return { ok: false, error: dbError(error, "تعذّر سحب الفاتورة") };
  return refresh(project);
}

// ---------------------------------------------------------------- العهد

const sendSchema = z.object({
  source: z.enum(["org", "own"]),
  fromProject: uuid.nullable(),
  to: z.uuid({ error: "اختر المستلم" }),
  project: uuid.nullable(),
  amount: money("اكتب المبلغ").refine((n) => n > 0, "اكتب المبلغ"),
  purpose: z.string().trim().min(2, "اكتب الغرض").max(120),
  note: z.string().trim().max(500),
});

export async function sendCustody(formData: FormData): Promise<Result> {
  const get = (k: string) => String(formData.get(k) ?? "");
  const d = sendSchema.safeParse({
    source: get("source"), fromProject: get("from_project") || null, to: get("to"), project: get("project") || null,
    amount: get("amount"), purpose: get("purpose"), note: get("note"),
  });
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const v = d.data;
  const supabase = await createClient();
  const file = formData.get("file");
  let path: string | null = null;
  let name: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE) return { ok: false, error: "حجم الملف أكبر من 10 ميغابايت" };
    if (!/^(image\/|application\/pdf)/.test(file.type)) return { ok: false, error: "ارفع صورة أو ملف PDF" };
    const safe = file.name.replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(-80);
    path = `custody/${crypto.randomUUID()}/${safe}`;
    name = file.name.slice(0, 200);
    const up = await supabase.storage.from("project-files").upload(path, file, { contentType: file.type || undefined });
    if (up.error) return { ok: false, error: "تعذّر رفع الإيصال" };
  }
  const { error } = await supabase.rpc("send_custody", {
    p_source: v.source, p_from_project: v.fromProject, p_to: v.to, p_project: v.project, p_amount: v.amount,
    p_purpose: v.purpose, p_note: v.note || null, p_file_path: path, p_file_name: name,
  });
  if (error) {
    if (path) await supabase.storage.from("project-files").remove([path]);
    return { ok: false, error: dbError(error, "تعذّر تحويل العهدة") };
  }
  return refresh(v.project ?? v.fromProject ?? undefined);
}

export async function answerCustody(project: string | null, id: string, accept: boolean, note: string): Promise<Result> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("answer_custody", { p_id: id, p_accept: accept, p_note: note.trim().slice(0, 500) || null });
  if (error) return { ok: false, error: dbError(error, "تعذّر تسجيل الرد") };
  return refresh(project ?? undefined);
}

export async function cancelCustody(project: string | null, id: string): Promise<Result> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_custody", { p_id: id });
  if (error) return { ok: false, error: dbError(error, "تعذّر سحب التحويل") };
  return refresh(project ?? undefined);
}

export async function settleCustody(holder: string, project: string | null, returned: string, note: string): Promise<Result> {
  const r = money("اكتب المبلغ المُعاد").safeParse(returned);
  if (!uuid.safeParse(holder).success || (project && !uuid.safeParse(project).success)) return { ok: false, error: "طلب غير صالح" };
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? "اكتب المبلغ المُعاد" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("settle_custody", { p_holder: holder, p_project: project, p_returned: r.data, p_note: note.trim().slice(0, 500) || null });
  if (error) return { ok: false, error: dbError(error, "تعذّرت التسوية") };
  return refresh(project ?? undefined);
}

export async function reimburseInvoices(ids: string[]): Promise<Result & { count?: number }> {
  const list = z.array(z.uuid()).min(1, "اختر فاتورة").max(300).safeParse(ids);
  if (!list.success) return { ok: false, error: list.error.issues[0]?.message ?? "طلب غير صالح" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reimburse_invoices", { p_ids: list.data });
  if (error) return { ok: false, error: dbError(error, "تعذّر تسجيل الصرف") };
  revalidatePath("/projects", "layout");
  return { ...refresh(), count: Number(data ?? 0) };
}

// ---------------------------------------------------------------- المناقلات

const moveSchema = z.object({
  project: z.uuid(),
  from: z.uuid({ error: "اختر البند المنقول منه" }),
  to: z.uuid({ error: "اختر البند المنقول إليه" }),
  amount: money("اكتب المبلغ").refine((n) => n > 0, "اكتب المبلغ"),
  reason: z.string().trim().min(3, "اكتب السبب").max(300),
});

export async function requestMove(input: z.input<typeof moveSchema>): Promise<Result> {
  const d = moveSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const v = d.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_budget_move", { p_project: v.project, p_from: v.from, p_to: v.to, p_amount: v.amount, p_reason: v.reason });
  if (error) return { ok: false, error: dbError(error, "تعذّر طلب المناقلة") };
  return refresh(v.project);
}

export async function decideMove(project: string, id: string, approve: boolean, note: string): Promise<Result> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_budget_move", { p_id: id, p_approve: approve, p_note: note.trim().slice(0, 500) || null });
  if (error) return { ok: false, error: dbError(error, "تعذّر تسجيل القرار") };
  return refresh(project);
}

export async function cancelMove(project: string, id: string): Promise<Result> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_budget_move", { p_id: id });
  if (error) return { ok: false, error: dbError(error, "تعذّر سحب المناقلة") };
  return refresh(project);
}
