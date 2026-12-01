"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type Result = { ok: true } | { ok: false; error: string };

const committee = z.enum(["development", "educational", "events", "sports", "food", "logistics", "motivation", "media", "improvement"]);
const teamSchema = z.object({
  project: z.uuid(),
  active: z.array(committee).min(1, "فعّل لجنة واحدة على الأقل"),
  members: z.array(z.object({ user_id: z.uuid(), committee, is_head: z.boolean() })).max(200),
});

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}

export async function saveTeam(input: z.input<typeof teamSchema>): Promise<Result> {
  const d = teamSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_team", { p_project: d.data.project, p_active: d.data.active, p_members: d.data.members });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ الفريق") };
  revalidatePath(`/projects/${d.data.project}`, "layout");
  return { ok: true };
}

export async function submitTeam(input: z.input<typeof teamSchema> & { note: string }): Promise<Result> {
  const saved = await saveTeam(input);
  if (!saved.ok) return saved;
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_team", { p_project: input.project, p_note: input.note.trim().slice(0, 1000) || null });
  if (error) return { ok: false, error: dbError(error, "تعذّر رفع الفريق") };
  revalidatePath(`/projects/${input.project}`, "layout");
  return { ok: true };
}

export async function decideTeam(projectId: string, approve: boolean, note: string): Promise<Result> {
  if (!z.uuid().safeParse(projectId).success) return { ok: false, error: "طلب غير صالح" };
  if (!approve && note.trim().length < 3) return { ok: false, error: "اكتب سبب الإعادة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_team", { p_project: projectId, p_approve: approve, p_note: note.trim().slice(0, 1000) });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ القرار") };
  revalidatePath(`/projects/${projectId}`, "layout");
  return { ok: true };
}
