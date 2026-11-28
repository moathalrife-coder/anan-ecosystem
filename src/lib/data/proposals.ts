import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Section, StageLevel } from "@/lib/roles";
import type { BudgetLine, ProposalStatus, ProposalStep } from "@/lib/proposals";

export type Proposal = {
  id: string;
  section: Section;
  stage_level: StageLevel;
  type_id: string | null;
  name: string;
  starts_on: string | null;
  ends_on: string | null;
  meetings_count: number | null;
  target_count: number | null;
  weekly_assignments: boolean;
  idea: string | null;
  goals: string | null;
  budget: BudgetLine[];
  attachments: { name: string; path: string }[];
  status: ProposalStatus;
  step: ProposalStep | null;
  author_id: string;
  project_id: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
  author: { full_name: string } | null;
  type: { name: string } | null;
};

export type Approval = {
  id: number;
  step: string;
  decision: string;
  card_decision: string | null;
  budget_decision: string | null;
  card_note: string | null;
  budget_note: string | null;
  note: string | null;
  at: string;
  actor_id: string | null;
};

const COLS =
  "id, section, stage_level, type_id, name, starts_on, ends_on, meetings_count, target_count, weekly_assignments, idea, goals, budget, attachments, status, step, author_id, project_id, submitted_at, created_at, updated_at, author:profiles!proposals_author_id_fkey(full_name), type:project_types(name)";

export async function listProposals() {
  const supabase = await createClient();
  const { data } = await supabase.from("proposals").select(COLS).order("updated_at", { ascending: false });
  return (data ?? []) as unknown as Proposal[];
}

export async function getProposal(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("proposals").select(COLS).eq("id", id).maybeSingle();
  if (!data) return null;
  const { data: approvals } = await supabase
    .from("approvals")
    .select("id, step, decision, card_decision, budget_decision, card_note, budget_note, note, at, actor_id")
    .eq("entity", "proposal")
    .eq("entity_id", id)
    .order("at");
  const actorIds = Array.from(new Set((approvals ?? []).map((a) => a.actor_id).filter(Boolean))) as string[];
  const { data: people } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", actorIds)
    : { data: [] };
  const names = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name as string]));
  return {
    proposal: data as unknown as Proposal,
    approvals: (approvals ?? []) as Approval[],
    names,
  };
}

export async function listProjectTypes() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("project_types")
    .select("id, name, auto_budget_lines, options, active")
    .order("sort");
  return (data ?? []) as { id: string; name: string; auto_budget_lines: string[]; options: string[]; active: boolean }[];
}
