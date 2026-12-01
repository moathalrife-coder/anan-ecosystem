import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type ThanksKind = "library" | "rec";
export type ThanksInfo = { thanks: number; thanked: boolean };

/** عدد الشكر لكل عنصر، وهل شكره المستخدم. يرجع خريطة فارغة إذا لم تُشغَّل SQL بعد */
export async function thanksFor(supabase: SupabaseClient, kind: ThanksKind, ids: string[]): Promise<Map<string, ThanksInfo>> {
  const out = new Map<string, ThanksInfo>();
  if (ids.length === 0) return out;
  const { data } = await supabase.rpc("thanks_summary", { p_kind: kind, p_ids: ids });
  for (const r of (data ?? []) as { target_id: string; n: number; mine: boolean }[]) out.set(r.target_id, { thanks: r.n, thanked: r.mine });
  return out;
}

export const withThanks = <T extends { id: string }>(rows: T[], m: Map<string, ThanksInfo>) =>
  rows.map((r) => ({ ...r, ...(m.get(r.id) ?? { thanks: 0, thanked: false }) }));
