import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { KnowledgeRec, LibraryEntry, PastProject, SeasonProject } from "@/lib/knowledge";

export async function getKnowledge() {
  const supabase = await createClient();
  const [recs, past, libs, cats, seasons] = await Promise.all([
    supabase.rpc("knowledge_recs"),
    supabase.rpc("past_projects"),
    supabase.from("library_entries").select("id, kind, title, ratings:library_ratings(rating)").eq("active", true).order("title"),
    supabase.from("template_items").select("title").eq("kind", "knowledge_category").eq("active", true).order("sort"),
    supabase.rpc("season_projects"),
  ]);
  return {
    recs: (recs.data ?? []) as KnowledgeRec[],
    past: (past.data ?? []) as PastProject[],
    seasons: (seasons.data ?? []) as SeasonProject[],
    libraries: ((libs.data ?? []) as unknown as { id: string; kind: LibraryEntry["kind"]; title: string; ratings: { rating: string }[] }[])
      .map((l) => ({ id: l.id, kind: l.kind, title: l.title, ratings: (l.ratings ?? []).map((x) => x.rating) })),
    categories: ((cats.data ?? []) as { title: string }[]).map((c) => c.title),
  };
}
