import "server-only";
import { createClient } from "@/lib/supabase/server";
import { creditsFor, thanksFor, withThanks } from "@/lib/data/thanks";
import type { KnowledgeRec, LibraryEntry, PastProject, SeasonProject } from "@/lib/knowledge";

export async function getKnowledge() {
  const supabase = await createClient();
  const [recs, past, libs, cats, seasons] = await Promise.all([
    supabase.rpc("knowledge_recs"),
    supabase.rpc("past_projects"),
    supabase.from("library_entries").select("id, kind, title, created_by, ratings:library_ratings(rating)").eq("active", true).order("title"),
    supabase.from("template_items").select("title").eq("kind", "knowledge_category").eq("active", true).order("sort"),
    supabase.rpc("season_projects"),
  ]);
  const recRows = (recs.data ?? []) as Omit<KnowledgeRec, "thanks" | "thanked">[];
  const rawLibs = (libs.data ?? []) as unknown as { id: string; kind: LibraryEntry["kind"]; title: string; created_by: string | null; ratings: { rating: string }[] }[];
  const credits = await creditsFor(supabase, rawLibs.map((l) => l.id));
  const libRows = rawLibs
    .map((l) => ({ id: l.id, kind: l.kind, title: l.title, created_by: l.created_by, ratings: (l.ratings ?? []).map((x) => x.rating), by: credits.get(l.id) ?? null }));
  const [recThanks, libThanks] = await Promise.all([
    thanksFor(supabase, "rec", recRows.filter((r) => r.author).map((r) => r.id)),
    thanksFor(supabase, "library", libRows.filter((l) => l.by).map((l) => l.id)),
  ]);
  return {
    recs: withThanks(recRows, recThanks) as KnowledgeRec[],
    past: (past.data ?? []) as PastProject[],
    seasons: (seasons.data ?? []) as SeasonProject[],
    libraries: withThanks(libRows, libThanks) as LibraryEntry[],
    categories: ((cats.data ?? []) as { title: string }[]).map((c) => c.title),
  };
}
