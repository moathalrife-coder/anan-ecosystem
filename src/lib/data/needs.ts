import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Committee } from "@/lib/team";
import type { Design, DesignEvent, Need, StockItem } from "@/lib/needs";

const NEED_COLS = "id, project_id, project_name, committee, title, qty, unit, meeting_id, note, source, wh_item, status, cost, decision_note, requested_by, created_at, requester:profiles!needs_requested_by_fkey(full_name)";
const DESIGN_COLS = "id, project_id, project_name, committee, title, kind, meeting_id, size, due_on, printed, copies, material, printer, details, status, cancelled, created_at, events:design_events(id, kind, body, status, file_path, file_name, at, by:profiles!design_events_by_user_fkey(full_name))";

/** الاحتياجات: لمشروع (واختيارياً للجنة)، أو كل ما يراه المستخدم */
export async function listNeeds(projectId?: string, committee?: Committee) {
  const supabase = await createClient();
  let q = supabase.from("needs").select(NEED_COLS).order("created_at", { ascending: false });
  if (projectId) q = q.eq("project_id", projectId);
  if (committee) q = q.eq("committee", committee);
  const { data } = await q.limit(500);
  return (data ?? []) as unknown as Need[];
}

export async function getStock() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("warehouse_stock");
  return (data ?? []) as StockItem[];
}

/** طلبات التصميم مع سجلها، وروابط مؤقتة للنسخ المرفوعة */
export async function listDesigns(projectId?: string, committee?: Committee) {
  const supabase = await createClient();
  let q = supabase.from("design_requests").select(DESIGN_COLS).order("created_at", { ascending: false });
  if (projectId) q = q.eq("project_id", projectId);
  if (committee) q = q.eq("committee", committee);
  const { data } = await q.limit(300);
  const list = (data ?? []) as unknown as Design[];
  const paths = list.flatMap((d) => d.events.filter((e) => e.file_path).map((e) => e.file_path!));
  const signed = paths.length ? (await supabase.storage.from("project-files").createSignedUrls(paths, 3600)).data ?? [] : [];
  const url = new Map(signed.map((s) => [s.path, s.signedUrl]));
  return list.map((d) => ({
    ...d,
    events: [...d.events].sort((a, b) => a.at.localeCompare(b.at)).map((e: DesignEvent) => ({ ...e, url: e.file_path ? url.get(e.file_path) ?? null : null })),
  }));
}
