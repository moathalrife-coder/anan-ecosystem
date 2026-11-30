import "server-only";
import { createClient } from "@/lib/supabase/server";
import { toReq, type MItemLite, type MMeeting, type MReq } from "@/lib/media";

export type MediaItem = MItemLite & {
  file_name: string;
  mime: string | null;
  caption: string | null;
  featured: boolean;
  uploaded_by: string | null;
  by: string | null;
  url: string;
};

type ReqRow = { id: string; project_id: string; title: string; meeting_id: string | null; data: Record<string, unknown> | null };

/** المتطلبات المعتمدة فقط تُحسب */
async function approvedReqs(projectIds: string[]) {
  if (!projectIds.length) return [] as ReqRow[];
  const supabase = await createClient();
  const [parts, items] = await Promise.all([
    supabase.from("committee_plan_parts").select("project_id").eq("committee", "media").eq("part", "coverage").eq("status", "approved")
      .in("project_id", projectIds),
    supabase.from("committee_plan_items").select("id, project_id, title, meeting_id, data").eq("committee", "media").eq("part", "coverage")
      .in("project_id", projectIds).order("sort"),
  ]);
  const ok = new Set((parts.data ?? []).map((p) => p.project_id as string));
  return ((items.data ?? []) as ReqRow[]).filter((r) => ok.has(r.project_id));
}

/** صفحة الإعلامية في المشروع: اللقاءات والمتطلبات والمواد بروابطها */
export async function getProjectMedia(projectId: string) {
  const supabase = await createClient();
  const [m, reqRows, it, part] = await Promise.all([
    supabase.from("meetings").select("id, meeting_date").eq("project_id", projectId).order("meeting_date").order("start_min"),
    approvedReqs([projectId]),
    supabase.from("media_items")
      .select("id, meeting_id, requirement_id, kind, file_path, file_name, mime, caption, featured, uploaded_by, created_at, by:profiles!media_items_uploaded_by_fkey(full_name)")
      .eq("project_id", projectId).order("created_at", { ascending: false }).limit(1000),
    supabase.from("committee_plan_parts").select("status").eq("project_id", projectId).eq("committee", "media").eq("part", "coverage").maybeSingle(),
  ]);
  const meetings: MMeeting[] = ((m.data ?? []) as { id: string; meeting_date: string }[]).map((x, i) => ({ ...x, n: i + 1 }));
  const rows = (it.data ?? []) as unknown as (Omit<MediaItem, "url" | "by"> & { file_path: string; by: { full_name: string } | null })[];
  const paths = rows.map((r) => r.file_path);
  const urls: Record<string, string> = {};
  if (paths.length) {
    const { data } = await supabase.storage.from("project-files").createSignedUrls(paths, 3600);
    (data ?? []).forEach((s) => { if (s.path) urls[s.path] = s.signedUrl ?? ""; });
  }
  const items: MediaItem[] = rows.map(({ file_path, by, ...r }) => ({ ...r, by: by?.full_name ?? null, url: urls[file_path] ?? "" }));
  return {
    meetings,
    reqs: reqRows.map(toReq),
    items,
    coverageStatus: (part.data?.status as string | undefined) ?? null,
  };
}

export type HubProject = {
  id: string;
  name: string;
  stage_level: string;
  section: string;
  leader: string | null;
  leader_id: string | null;
  meetings: MMeeting[];
  reqs: MReq[];
  items: MItemLite[];
  last: string | null;
};

/** لوحة الإعلام: كل المشاريع الجارية المرئية للمستخدم */
export async function getMediaHub(): Promise<HubProject[]> {
  const supabase = await createClient();
  const { data: ps } = await supabase.from("projects")
    .select("id, name, stage_level, section, leader_id, leader:profiles!projects_leader_id_fkey(full_name)")
    .eq("status", "active").order("created_at", { ascending: false });
  const projects = (ps ?? []) as unknown as { id: string; name: string; stage_level: string; section: string; leader_id: string | null; leader: { full_name: string } | null }[];
  const ids = projects.map((p) => p.id);
  if (!ids.length) return [];
  const [m, reqRows, it] = await Promise.all([
    supabase.from("meetings").select("id, project_id, meeting_date").in("project_id", ids).order("meeting_date").order("start_min"),
    approvedReqs(ids),
    supabase.from("media_items").select("id, project_id, meeting_id, requirement_id, kind, created_at").in("project_id", ids)
      .order("created_at", { ascending: false }).limit(20000),
  ]);
  const meetings = (m.data ?? []) as { id: string; project_id: string; meeting_date: string }[];
  const items = (it.data ?? []) as (MItemLite & { project_id: string })[];
  return projects.map((p) => {
    const mine = items.filter((i) => i.project_id === p.id);
    return {
      id: p.id,
      name: p.name,
      stage_level: p.stage_level,
      section: p.section,
      leader: p.leader?.full_name ?? null,
      leader_id: p.leader_id,
      meetings: meetings.filter((x) => x.project_id === p.id).map((x, i) => ({ id: x.id, meeting_date: x.meeting_date, n: i + 1 })),
      reqs: reqRows.filter((r) => r.project_id === p.id).map(toReq),
      items: mine,
      last: mine[0]?.created_at ?? null,
    };
  });
}
