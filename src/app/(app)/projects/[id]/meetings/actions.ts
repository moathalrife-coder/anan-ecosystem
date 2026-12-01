"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type Result = { ok: true } | { ok: false; error: string };

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}
const refresh = (projectId: string) => revalidatePath(`/projects/${projectId}`, "layout");
const committee = z.enum(["development", "educational", "events", "sports", "food", "logistics", "motivation", "media", "improvement"]);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const meetingSchema = z.object({
  id: z.uuid().nullable(),
  project: z.uuid(),
  title: z.string().trim().min(3, "اكتب عنوان الاجتماع").max(150),
  kind: z.enum(["prep", "committee", "review", "urgent"]),
  committee: committee.nullable(),
  program: z.uuid().nullable(),
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\+03:00$/, "حدد موعد الاجتماع"),
  duration: z.number().int().min(15).max(480),
  remote: z.boolean(),
  place: z.string().trim().max(300),
  agenda: z.array(z.string().trim().max(200)).max(20),
  invitees: z.array(z.uuid()).min(1, "اختر المدعوين").max(80),
});

export async function saveMeeting(input: z.input<typeof meetingSchema>): Promise<Result & { id?: string }> {
  const d = meetingSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير مكتملة" };
  const x = d.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_team_meeting", {
    p_id: x.id, p_project: x.project, p_title: x.title, p_kind: x.kind, p_committee: x.kind === "committee" ? x.committee : null,
    p_program: x.kind === "review" ? x.program : null, p_starts: x.startsAt, p_duration: x.duration, p_remote: x.remote,
    p_place: x.place, p_agenda: x.agenda.filter(Boolean), p_invitees: x.invitees,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ الاجتماع") };
  refresh(x.project);
  return { ok: true, id: data as string };
}

export async function cancelMeeting(project: string, id: string, reason: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_team_meeting", { p_id: id, p_reason: reason.trim().slice(0, 500) });
  if (error) return { ok: false, error: dbError(error, "تعذّر الإلغاء") };
  refresh(project);
  return { ok: true };
}

const itemSchema = z.object({
  project: z.uuid(),
  meeting: z.uuid(),
  kind: z.enum(["decision", "recommendation"]),
  body: z.string().trim().min(3, "اكتب النص").max(500),
  owner: z.uuid().nullable(),
  due: date.nullable(),
  outputs: z.array(z.object({ type: z.enum(["text", "pdf", "image", "video", "link", "action", "check"]), note: z.string().max(200).optional() })).min(1).max(6),
  action: z.string().max(40).nullable(),
  category: z.string().max(60).nullable(),
});

export async function addItem(input: z.input<typeof itemSchema>): Promise<Result> {
  const d = itemSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير مكتملة" };
  const x = d.data;
  const supabase = await createClient();
  const dec = x.kind === "decision";
  const { error } = await supabase.rpc("add_meeting_item", {
    p_meeting: x.meeting, p_kind: x.kind, p_body: x.body, p_owner: dec ? x.owner : null, p_due: dec ? x.due : null,
    p_outputs: dec ? x.outputs : null, p_action: dec ? x.action : null, p_category: dec ? null : x.category,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر الإضافة") };
  refresh(x.project);
  return { ok: true };
}

export async function removeItem(project: string, id: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_meeting_item", { p_item: id });
  if (error) return { ok: false, error: dbError(error, "تعذّر الحذف") };
  refresh(project);
  return { ok: true };
}

export async function decisionAction(project: string, id: string, action: "done" | "postpone" | "cancel", due: string | null, note: string): Promise<Result> {
  if (due && !date.safeParse(due).success) return { ok: false, error: "التاريخ غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decision_action", { p_item: id, p_action: action, p_due: due, p_note: note.trim().slice(0, 500) });
  if (error) return { ok: false, error: dbError(error, "تعذّر الحفظ") };
  refresh(project);
  return { ok: true };
}

export async function setRecommendation(project: string, id: string, category: string | null, toKnowledge: boolean): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_recommendation", { p_item: id, p_category: category, p_to_knowledge: toKnowledge });
  if (error) return { ok: false, error: dbError(error, "تعذّر الحفظ") };
  refresh(project);
  return { ok: true };
}

export async function closeMinutes(project: string, id: string, notes: string, attendance: Record<string, string>): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_minutes", { p_meeting: id, p_notes: notes.trim().slice(0, 5000), p_attendance: attendance });
  if (error) return { ok: false, error: dbError(error, "تعذّر إغلاق المحضر") };
  refresh(project);
  return { ok: true };
}

export async function reopenMinutes(project: string, id: string, reason: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("reopen_minutes", { p_meeting: id, p_reason: reason.trim().slice(0, 500) });
  if (error) return { ok: false, error: dbError(error, "تعذّر إعادة الفتح") };
  refresh(project);
  return { ok: true };
}
