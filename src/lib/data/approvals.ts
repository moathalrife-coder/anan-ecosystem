import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { RuleRow } from "@/lib/approvals";

/** كل قواعد الاعتماد المحفوظة (العامة واستثناءات المشاريع) */
export const getRules = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.from("approval_rules").select("key, project_id, value");
  return (data ?? []) as RuleRow[];
});
