import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { InboxSuggestion, MySuggestion } from "@/lib/suggestions";

export async function getSuggestions(reviewer: boolean) {
  const supabase = await createClient();
  const [mine, inbox] = await Promise.all([
    supabase.rpc("my_suggestions"),
    reviewer ? supabase.rpc("suggestions_inbox") : Promise.resolve({ data: [] }),
  ]);
  return { mine: (mine.data ?? []) as MySuggestion[], inbox: (inbox.data ?? []) as InboxSuggestion[] };
}
