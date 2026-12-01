"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { CLOSES, PREPS } from "@/lib/schedule";

export type Result = { ok: true } | { ok: false; error: string };

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}

const minute = z.number().int().min(360).max(1440).refine((v) => v % 15 === 0, "الوقت بخطوات ربع ساعة");
const win = z.object({
  start: minute,
  end: minute,
  prep: z.number().refine((v) => PREPS.includes(v), "وقت الإعداد غير صالح"),
  close: z.number().refine((v) => CLOSES.includes(v), "وقت الإغلاق غير صالح"),
}).refine((w) => w.end > w.start, "وقت النهاية يجب أن يكون بعد البداية");

const committee = z.enum(["development", "educational", "events", "sports", "food", "logistics", "motivation", "media", "improvement"]);

function done(project: string) {
  revalidatePath(`/projects/${project}`, "layout");
  return { ok: true } as const;
}

export async function saveDefaults(project: string, w: z.input<typeof win>, basePlace: string): Promise<Result> {
  const d = win.safeParse(w);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_schedule_defaults", {
    p_project: project, p_start: d.data.start, p_end: d.data.end, p_prep: d.data.prep, p_close: d.data.close,
    p_base_place: basePlace.trim().slice(0, 200),
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ وقت اللقاء") };
  return done(project);
}

const meetingSchema = z.object({
  project: z.uuid(),
  meeting: z.uuid().nullable(),
  date: z.iso.date({ error: "حدد تاريخ اللقاء" }),
  win,
  place: z.string().max(300),
  notifyLogistics: z.boolean(),
});

export async function saveMeeting(input: z.input<typeof meetingSchema>): Promise<Result> {
  const d = meetingSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const v = d.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_meeting", {
    p_project: v.project, p_meeting: v.meeting, p_date: v.date, p_start: v.win.start, p_end: v.win.end,
    p_prep: v.win.prep, p_close: v.win.close, p_place: v.place.trim(), p_notify_logistics: v.notifyLogistics,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ اللقاء") };
  return done(v.project);
}

export async function deleteMeeting(project: string, meeting: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_meeting", { p_meeting: meeting });
  if (error) return { ok: false, error: dbError(error, "تعذّر حذف اللقاء") };
  return done(project);
}

const requestSchema = z.object({
  project: z.uuid(),
  meeting: z.uuid().nullable(),
  action: z.enum(["move", "add", "delete"]),
  date: z.iso.date().nullable(),
  win: win.nullable(),
  place: z.string().max(300),
  reason: z.string().trim().min(3, "اكتب سبب التغيير").max(500),
});

/** بعد إرسال الجدول: تغيير التاريخ أو إضافة لقاء أو حذفه يُرسل للاعتماد */
export async function requestMeetingChange(input: z.input<typeof requestSchema>): Promise<Result> {
  const d = requestSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const v = d.data;
  if (v.action !== "delete" && (!v.date || !v.win)) return { ok: false, error: "حدد تاريخ اللقاء ووقته" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_meeting_change", {
    p_project: v.project, p_meeting: v.meeting, p_action: v.action, p_date: v.date,
    p_start: v.win?.start ?? null, p_end: v.win?.end ?? null, p_prep: v.win?.prep ?? null, p_close: v.win?.close ?? null,
    p_place: v.place.trim(), p_reason: v.reason,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر إرسال الطلب") };
  revalidatePath(`/projects/${v.project}`, "layout");
  return { ok: true };
}

const segSchema = z.object({
  title: z.string().trim().min(2, "اكتب اسم الفقرة").max(120),
  type_id: z.uuid().nullable(),
  duration_min: z.number().int().min(15).max(180).refine((v) => v % 15 === 0, "المدة بخطوات ربع ساعة"),
  committee: committee.nullable(),
  note: z.string().max(500).nullable(),
});

export async function saveProgram(project: string, meeting: string | null, segments: z.input<typeof segSchema>[]): Promise<Result> {
  const d = z.array(segSchema).max(40).safeParse(segments);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_program", { p_project: project, p_meeting: meeting, p_segments: d.data });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ البرنامج") };
  return done(project);
}

export async function resetProgram(project: string, meeting: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("reset_program", { p_meeting: meeting });
  if (error) return { ok: false, error: dbError(error, "تعذّر الرجوع للقالب") };
  return done(project);
}

export async function sendSchedule(project: string, to: string[], note: string): Promise<Result> {
  const d = z.array(z.enum(["members", "heads", "stage_leader"])).min(1, "اختر من يصله الجدول").safeParse(to);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("send_schedule", { p_project: project, p_to: d.data, p_note: note.trim().slice(0, 500) || null });
  if (error) return { ok: false, error: dbError(error, "تعذّر إرسال الجدول") };
  return done(project);
}
