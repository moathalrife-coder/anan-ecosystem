import "server-only";
import { creditsFor, thanksFor, withThanks } from "@/lib/data/thanks";
import { createClient } from "@/lib/supabase/server";
import type { Committee } from "@/lib/team";
import { splitGoals, type FieldRule, type PlanItem, type PlanPart } from "@/lib/plans";
import { LIB_OF, type LibEntry } from "@/lib/libraries";

export type CommitteeSegment = { id: string; meeting_id: string | null; title: string; duration_min: number; note: string | null };
export type CommitteeTask = { id: string; title: string; status: string; due_on: string | null; assignee: { full_name: string } | null };
export type SiteCheck = { item_id: string; check_title: string; ok: boolean; note: string | null; fixer: string | null; checked_at: string };
export type CommitteeMember = { user_id: string; is_head: boolean; profile: { full_name: string } | null };

export async function getCommitteePlan(projectId: string, committee: Committee) {
  const supabase = await createClient();
  const [parts, items, meetings, segs, tasks, members, ctx] = await Promise.all([
    supabase.from("committee_plan_parts").select("committee, part, status, submitted_at, decided_at, note")
      .eq("project_id", projectId).eq("committee", committee),
    supabase.from("committee_plan_items").select("id, committee, part, meeting_id, title, data, sort")
      .eq("project_id", projectId).eq("committee", committee).order("sort"),
    supabase.from("meetings").select("id, meeting_date, own_program").eq("project_id", projectId).order("meeting_date").order("start_min"),
    supabase.from("program_segments").select("id, meeting_id, title, duration_min, note")
      .eq("project_id", projectId).eq("committee", committee).order("sort"),
    supabase.from("tasks").select("id, title, status, due_on, assignee:profiles!tasks_assignee_id_fkey(full_name)")
      .eq("project_id", projectId).eq("committee", committee).neq("status", "cancelled").order("due_on", { nullsFirst: false }),
    supabase.from("team_members").select("user_id, is_head, profile:profiles!team_members_user_id_fkey(full_name)")
      .eq("project_id", projectId).eq("committee", committee),
    supabase.rpc("plan_context", { p_project: projectId }),
  ]);
  const lib = LIB_OF[committee];
  const [entries, checks, templates, rules] = await Promise.all([
    lib
      ? supabase.from("library_entries")
          .select("id, kind, title, data, created_by, project_id, created_at, origin:projects!library_entries_project_id_fkey(name), ratings:library_ratings(project_id, rating, note, rated_at, project:projects(name))")
          .eq("kind", lib).eq("active", true).order("title")
      : Promise.resolve({ data: [] }),
    committee === "logistics"
      ? supabase.from("site_checks").select("item_id, check_title, ok, note, fixer, checked_at").eq("project_id", projectId)
      : Promise.resolve({ data: [] }),
    committee === "logistics" || committee === "media"
      ? supabase.from("template_items").select("id, group_label, title, sort")
          .eq("kind", committee === "logistics" ? "site_check" : "media_recommendation").eq("active", true).order("sort")
      : Promise.resolve({ data: [] }),
    supabase.from("plan_field_rules").select("committee, part, field_key, core").eq("committee", committee),
  ]);
  const rawLib = (entries.data ?? []) as unknown as Omit<LibEntry, "thanks" | "thanked" | "creator">[];
  const ids = rawLib.map((e) => e.id);
  const [libThanks, credits] = await Promise.all([thanksFor(supabase, "library", ids), creditsFor(supabase, ids)]);
  const libRows = rawLib.map((e) => ({ ...e, creator: credits.has(e.id) ? { full_name: credits.get(e.id)! } : null }));
  const c = (ctx.data ?? {}) as { goals?: string; team?: number; participants?: number; prizes_budget?: number };
  return {
    parts: (parts.data ?? []) as PlanPart[],
    items: (items.data ?? []) as PlanItem[],
    meetings: (meetings.data ?? []) as { id: string; meeting_date: string; own_program: boolean }[],
    segments: (segs.data ?? []) as CommitteeSegment[],
    tasks: (tasks.data ?? []) as unknown as CommitteeTask[],
    members: (members.data ?? []) as unknown as CommitteeMember[],
    goals: splitGoals(c.goals),
    /** الحضور المتوقع: المشاركون المستهدفون والفريق */
    attendance: { participants: c.participants ?? 0, team: c.team ?? 0 },
    /** مبلغ بند «الجوائز» في الميزانية المعتمدة */
    prizesBudget: Number(c.prizes_budget ?? 0),
    library: withThanks(libRows, libThanks) as LibEntry[],
    siteChecks: (checks.data ?? []) as SiteCheck[],
    /** تعديلات الإعدادات على الأساسي والاختياري */
    rules: (rules.data ?? []) as FieldRule[],
    templates: (templates.data ?? []) as { id: string; group_label: string | null; title: string; sort: number }[],
  };
}

/** حالة أجزاء الخطط لكل لجان المشروع (لبطاقات الفريق والنظرة العامة) */
export async function getPlansProgress(projectId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("committee_plan_parts").select("committee, part, status").eq("project_id", projectId);
  return (data ?? []) as Pick<PlanPart, "committee" | "part" | "status">[];
}
