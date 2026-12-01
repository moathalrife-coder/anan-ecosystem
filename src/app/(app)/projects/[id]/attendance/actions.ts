"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { Marks } from "@/lib/attendance";

export type Result = { ok: true } | { ok: false; error: string };

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}
const uuid = /^[0-9a-f-]{36}$/i;
const refresh = (projectId: string) => revalidatePath(`/projects/${projectId}`, "layout");

/** تسجيل الحضور (دفعة واحدة، تصلح للمزامنة بعد انقطاع الاتصال) */
export async function markAttendance(project: string, meeting: string, marks: Marks): Promise<Result> {
  const keys = Object.keys(marks);
  if (!uuid.test(meeting) || keys.length === 0 || keys.length > 300 || keys.some((k) => !uuid.test(k))) return { ok: false, error: "بيانات الحضور غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_attendance", { p_meeting: meeting, p_marks: marks });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ الحضور") };
  return { ok: true };
}

export async function finishMeeting(project: string, meeting: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("finish_meeting", { p_meeting: meeting });
  if (error) return { ok: false, error: dbError(error, "تعذّر إنهاء اللقاء") };
  refresh(project);
  return { ok: true };
}

export async function reopenMeeting(project: string, meeting: string, reason: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("reopen_meeting", { p_meeting: meeting, p_reason: reason.trim().slice(0, 500) });
  if (error) return { ok: false, error: dbError(error, "تعذّر إعادة الفتح") };
  refresh(project);
  return { ok: true };
}

export async function addNote(project: string, participant: string, meeting: string | null, body: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_participant_note", { p_participant: participant, p_meeting: meeting, p_body: body.trim().slice(0, 500) });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ الملاحظة") };
  refresh(project);
  return { ok: true };
}

export async function deleteNote(project: string, id: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_participant_note", { p_id: id });
  if (error) return { ok: false, error: dbError(error, "تعذّر الحذف") };
  refresh(project);
  return { ok: true };
}

/** إنجاز مهمة مخرجها تأكيد فقط من اللوحة الميدانية */
export async function confirmTask(project: string, task: string): Promise<Result> {
  if (!uuid.test(task)) return { ok: false, error: "مهمة غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("deliver_task", { p_task: task, p_items: [{ type: "check", value: "confirmed" }] });
  if (error) return { ok: false, error: dbError(error, "تعذّر إنجاز المهمة") };
  refresh(project);
  return { ok: true };
}
