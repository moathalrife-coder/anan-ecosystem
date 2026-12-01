"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { PLAN_PARTS, cleanPlanData, missingCore, splitGoals, withRules, type FieldRule, type PlanData } from "@/lib/plans";
import { COMMITTEE_LABEL, type Committee } from "@/lib/team";
import { LIBS, libAsPart } from "@/lib/libraries";

export type Result = { ok: true } | { ok: false; error: string };

function dbError(e: { message?: string } | null, fallback: string) {
  const m = e?.message ?? "";
  return /[؀-ۿ]/.test(m) && !/[A-Za-z]{4}/.test(m) ? m : fallback;
}

const committee = z.enum(["development", "educational", "events", "sports", "food", "logistics", "motivation", "media", "improvement"]);

const itemSchema = z.object({
  project: z.uuid(),
  committee,
  part: z.string().max(40),
  item: z.uuid().nullable(),
  title: z.string().trim().min(2, "اكتب عنواناً للعنصر").max(200),
  meeting: z.uuid().nullable(),
  data: z.record(z.string(), z.unknown()),
});

function done(project: string, c: string) {
  revalidatePath(`/projects/${project}/committees/${c}`);
  revalidatePath(`/projects/${project}`, "layout");
  return { ok: true } as const;
}

export async function savePlanItem(input: z.input<typeof itemSchema>): Promise<Result> {
  const d = itemSchema.safeParse(input);
  if (!d.success) return { ok: false, error: d.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const v = d.data;
  const def = PLAN_PARTS[v.committee as Committee].find((p) => p.key === v.part);
  if (!def) return { ok: false, error: "جزء غير معروف" };
  const supabase = await createClient();
  const [ctx, proj] = await Promise.all([
    supabase.rpc("plan_context", { p_project: v.project }),
    supabase.from("projects").select("active_committees").eq("id", v.project).maybeSingle(),
  ]);
  const goals = splitGoals((ctx.data as { goals?: string } | null)?.goals);
  const committees = ((proj.data?.active_committees ?? []) as Committee[]).filter((c) => c !== v.committee).map((c) => COMMITTEE_LABEL[c]);
  const clean = cleanPlanData(def, v.data, { goals, committees });
  if (!clean.ok) return clean;
  const data = clean.data;
  const { error } = await supabase.rpc("save_plan_item", {
    p_project: v.project, p_committee: v.committee, p_part: v.part, p_item: v.item,
    p_title: v.title, p_meeting: def.meeting ? v.meeting : null, p_data: data,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ العنصر") };
  return done(v.project, v.committee);
}

/**
 * حفظ «خطة اللقاءات»: عناصر كل لقاء تغيّر دفعة واحدة.
 * ما حُذف من صفحة اللقاء يُحذف، والجديد يُضاف، والموجود يُحدَّث.
 */
export async function saveMeetingPlan(
  project: string, c: string, part: string,
  changes: { meeting: string; items: { id: string | null; title: string; data: PlanData }[] }[],
): Promise<Result> {
  const p = committee.safeParse(c);
  if (!p.success) return { ok: false, error: "لجنة غير معروفة" };
  const def = PLAN_PARTS[p.data].find((x) => x.key === part);
  if (!def?.meeting) return { ok: false, error: "جزء غير معروف" };
  const supabase = await createClient();
  const meetings = changes.map((x) => x.meeting);
  const { data: existing } = await supabase.from("committee_plan_items").select("id, meeting_id")
    .eq("project_id", project).eq("committee", p.data).eq("part", part).in("meeting_id", meetings);
  const kept = new Set(changes.flatMap((x) => x.items.map((i) => i.id)).filter(Boolean));
  for (const row of existing ?? []) {
    if (kept.has(row.id)) continue;
    const { error } = await supabase.rpc("delete_plan_item", { p_item: row.id });
    if (error) return { ok: false, error: dbError(error, "تعذّر حذف عنصر") };
  }
  for (const ch of changes) {
    for (const it of ch.items) {
      const r = await savePlanItem({ project, committee: p.data, part, item: it.id, title: it.title, meeting: ch.meeting, data: it.data });
      if (!r.ok) return { ok: false, error: `${r.error} (${it.title || "عنصر بلا عنوان"})` };
    }
  }
  return done(project, c);
}

export async function deletePlanItem(project: string, c: string, item: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_plan_item", { p_item: item });
  if (error) return { ok: false, error: dbError(error, "تعذّر حذف العنصر") };
  return done(project, c);
}

export async function submitParts(project: string, c: string, parts: string[], note: string): Promise<Result> {
  const p = committee.safeParse(c);
  if (!p.success || parts.length === 0) return { ok: false, error: "اختر جزءاً مكتملاً واحداً على الأقل" };
  const supabase = await createClient();
  // لا يُرفع جزء فيه بند ينقصه حقل أساسي
  const [{ data: items }, { data: rules }] = await Promise.all([
    supabase.from("committee_plan_items").select("part, title, meeting_id, data")
      .eq("project_id", project).eq("committee", p.data).in("part", parts),
    supabase.from("plan_field_rules").select("committee, part, field_key, core").eq("committee", p.data),
  ]);
  const defs = withRules(p.data, PLAN_PARTS[p.data], (rules ?? []) as FieldRule[]);
  for (const it of (items ?? []) as { part: string; title: string; meeting_id: string | null; data: PlanData }[]) {
    const def = defs.find((x) => x.key === it.part);
    if (!def) continue;
    const miss = missingCore(def, it);
    if (miss.length) return { ok: false, error: `أكمل الأساسي في «${def.label}»: ${it.title} (ينقص ${miss.join("، ")})` };
  }
  const { error } = await supabase.rpc("submit_plan_parts", {
    p_project: project, p_committee: p.data, p_parts: parts, p_note: note.trim().slice(0, 1000) || null,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر رفع الخطة") };
  return done(project, c);
}

export async function decidePart(project: string, c: string, part: string, decision: "approve" | "return", note: string): Promise<Result> {
  const p = committee.safeParse(c);
  if (!p.success) return { ok: false, error: "لجنة غير معروفة" };
  if (decision === "return" && note.trim().length < 3) return { ok: false, error: "اكتب سبب الإعادة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_plan_part", {
    p_project: project, p_committee: p.data, p_part: part, p_decision: decision, p_note: note.trim().slice(0, 1000) || null,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر تسجيل القرار") };
  return done(project, c);
}

export async function copyPlanItems(project: string, c: string, part: string, items: string[], meeting: string | null): Promise<Result> {
  const p = committee.safeParse(c);
  const ids = z.array(z.uuid()).min(1, "اختر عنصراً واحداً على الأقل").max(50).safeParse(items);
  if (!p.success) return { ok: false, error: "لجنة غير معروفة" };
  if (!ids.success) return { ok: false, error: ids.error.issues[0]?.message ?? "اختر عناصر صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("copy_plan_items", {
    p_project: project, p_committee: p.data, p_part: part, p_items: ids.data, p_meeting: meeting,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر النسخ") };
  return done(project, c);
}

export type PastProject = { id: string; name: string; season: string | null; items: { id: string; title: string }[] };

/** عناصر نفس الجزء في المشاريع الأخرى التي يراها المستخدم (للنسخ من مشروع سابق) */
export async function pastPlanItems(project: string, c: string, part: string): Promise<PastProject[]> {
  const p = committee.safeParse(c);
  if (!p.success) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("committee_plan_items")
    .select("id, title, project_id, project:projects!committee_plan_items_project_id_fkey(name, season)")
    .eq("committee", p.data).eq("part", part).neq("project_id", project)
    .order("project_id").order("sort").limit(300);
  const map = new Map<string, PastProject>();
  for (const r of (data ?? []) as unknown as { id: string; title: string; project_id: string; project: { name: string; season: string | null } | null }[]) {
    const e = map.get(r.project_id) ?? { id: r.project_id, name: r.project?.name ?? "مشروع", season: r.project?.season ?? null, items: [] };
    e.items.push({ id: r.id, title: r.title });
    map.set(r.project_id, e);
  }
  return [...map.values()];
}

// ---------------------------------------------------------------------
// المكتبات المشتركة
// ---------------------------------------------------------------------
const libKind = z.enum(["restaurant", "consultant", "activity"]);

export async function saveLibraryEntry(project: string, c: string, kind: string, entry: string | null, title: string, raw: Record<string, unknown>): Promise<Result> {
  const k = libKind.safeParse(kind);
  if (!k.success) return { ok: false, error: "مكتبة غير معروفة" };
  if (title.trim().length < 2) return { ok: false, error: "اكتب الاسم" };
  const clean = cleanPlanData(libAsPart(LIBS[k.data]), raw, { goals: [], committees: [] });
  if (!clean.ok) return clean;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_library_entry", {
    p_project: project, p_kind: k.data, p_entry: entry, p_title: title.trim().slice(0, 200), p_data: clean.data,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر الحفظ في المكتبة") };
  return done(project, c);
}

export async function archiveLibraryEntry(project: string, c: string, entry: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_library_entry", { p_entry: entry });
  if (error) return { ok: false, error: dbError(error, "تعذّر الحذف من المكتبة") };
  return done(project, c);
}

export async function rateLibraryEntry(project: string, c: string, entry: string, rating: string, note: string): Promise<Result> {
  if (!["أ", "ب", "ج", "د"].includes(rating)) return { ok: false, error: "اختر التقييم" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("rate_library_entry", {
    p_project: project, p_entry: entry, p_rating: rating, p_note: note.trim().slice(0, 1000) || null,
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ التقييم") };
  return done(project, c);
}

// ---------------------------------------------------------------------
// فحص المواقع
// ---------------------------------------------------------------------
const checkSchema = z.array(z.object({
  title: z.string().trim().min(2).max(200),
  ok: z.boolean().nullable(),
  note: z.string().max(1000).optional(),
  fixer: z.enum(["صاحب الموقع", "قائد المشروع", "مسؤول اللوجستية"]).nullable().optional(),
})).max(60);

export async function saveSiteChecks(project: string, item: string, checks: z.input<typeof checkSchema>): Promise<Result> {
  const d = checkSchema.safeParse(checks);
  if (!d.success) return { ok: false, error: "بيانات الفحص غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_site_checks", {
    p_item: item,
    p_checks: d.data.filter((x) => x.ok !== null).map((x) => ({ title: x.title, ok: x.ok, note: x.ok ? null : x.note?.trim() || null, fixer: x.ok ? null : x.fixer ?? null })),
  });
  if (error) return { ok: false, error: dbError(error, "تعذّر حفظ الفحص") };
  return done(project, "logistics");
}

export async function addSiteTemplate(project: string, type: string, title: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_site_check_template", { p_project: project, p_type: type.trim(), p_title: title.trim().slice(0, 200) });
  if (error) return { ok: false, error: dbError(error, "تعذّر تعديل القالب") };
  return done(project, "logistics");
}

export async function removeSiteTemplate(project: string, id: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_site_check_template", { p_project: project, p_id: id });
  if (error) return { ok: false, error: dbError(error, "تعذّر تعديل القالب") };
  return done(project, "logistics");
}

// ---------------------------------------------------------------------
// الإعلامية
// ---------------------------------------------------------------------
export async function generateMediaTasks(project: string): Promise<Result & { count?: number }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("generate_media_tasks", { p_project: project });
  if (error) return { ok: false, error: dbError(error, "تعذّر إنشاء المهام") };
  revalidatePath(`/projects/${project}/tasks`);
  return { ...done(project, "media"), count: data as number };
}

/** إضافة توصيات من مكتبة الإعدادات إلى خطة الإعلامية */
export async function addMediaRecs(project: string, recs: { title: string; kind: string | null }[]): Promise<Result> {
  if (recs.length === 0 || recs.length > 30) return { ok: false, error: "اختر توصية واحدة على الأقل" };
  const supabase = await createClient();
  const kinds = ["صور", "مونتاج", "تصميم", "تصوير سناب", "إعلان"];
  for (const r of recs) {
    const { error } = await supabase.rpc("save_plan_item", {
      p_project: project, p_committee: "media", p_part: "recommendations", p_item: null,
      p_title: r.title.slice(0, 200), p_meeting: null, p_data: r.kind && kinds.includes(r.kind) ? { kind: r.kind } : {},
    });
    if (error) return { ok: false, error: dbError(error, "تعذّر إضافة التوصيات") };
  }
  return done(project, "media");
}

/** فتح رابط الأسئلة القبلية أو البعدية لجلسة، أو إغلاقه */
export async function setQuizPhase(project: string, c: string, item: string, phase: "pre" | "post" | "closed"): Promise<Result> {
  if (!z.uuid().safeParse(item).success || !["pre", "post", "closed"].includes(phase)) return { ok: false, error: "بيانات غير صالحة" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("open_quiz", { p_item: item, p_phase: phase });
  if (error) return { ok: false, error: dbError(error, "تعذّر فتح الرابط") };
  return done(project, c);
}
