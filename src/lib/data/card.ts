import "server-only";
import { createClient } from "@/lib/supabase/server";
import { listDesigns } from "@/lib/data/needs";
import { getTeamMeetings } from "@/lib/data/meetings";
import { KIND_LABEL } from "@/lib/meetings";
import { committeeOf } from "@/lib/team";
import { EMPTY_FILE, type AutoDoc, type Doc, type ElKey, type MarketingFile } from "@/lib/marketing";

export type Org = {
  name: string;
  contact_phone: string | null;
  whatsapp: string | null;
  socials: Record<string, string>;
  store_url: string | null;
  footer_line: string | null;
};

const MK_COLS =
  "tagline, goals, activities, has_guests, guests, visits, destination, team, price, old_price, discount_until, reg_from, reg_to, seats, store_url, extras, output, design_request_id, completed_at";

/** الملف التسويقي وحالته، مع روابط الصور (للعرض) */
export async function getMarketing(projectId: string) {
  const supabase = await createClient();
  const [m, s, o] = await Promise.all([
    supabase.from("marketing_files").select(MK_COLS).eq("project_id", projectId).maybeSingle(),
    supabase.rpc("marketing_status", { p_project: projectId }),
    supabase.from("organization").select("name, contact_phone, whatsapp, socials, store_url, footer_line").maybeSingle(),
  ]);
  const file = { ...EMPTY_FILE, ...((m.data as Partial<MarketingFile> | null) ?? {}) } as MarketingFile;
  const status = (s.data as { missing: ElKey[]; trip: boolean } | null) ?? { missing: [], trip: false };
  const paths = [
    ...file.guests.map((g) => g.photo), ...file.visits.map((v) => v.photo), ...file.team.map((t) => t.photo), file.destination?.photo ?? null,
  ].filter((p): p is string => !!p);
  const signed = paths.length ? (await supabase.storage.from("project-files").createSignedUrls(paths, 3600)).data ?? [] : [];
  const photos = Object.fromEntries(signed.filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
  const org = (o.data as Org | null) ?? { name: "عنان | ملتقى آمن للشباب", contact_phone: null, whatsapp: null, socials: {}, store_url: null, footer_line: null };
  return { file, missing: status.missing, trip: status.trip, photos, org };
}

/** مستندات المشروع (حسب مستوى الرؤية) والتصاميم المعتمدة */
export async function getDocuments(projectId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("project_documents")
    .select("id, folder, name, file_name, file_path, size_bytes, visibility, expires_on, previous_id, superseded, uploaded_by, created_at, up:profiles!project_documents_uploaded_by_fkey(full_name)")
    .eq("project_id", projectId).order("created_at", { ascending: false });
  const rows = (data ?? []) as unknown as (Omit<Doc, "by" | "url"> & { file_path: string; up: { full_name: string } | null })[];
  const signed = rows.length ? (await supabase.storage.from("project-files").createSignedUrls(rows.map((r) => r.file_path), 3600)).data ?? [] : [];
  const url = new Map(signed.map((s) => [s.path, s.signedUrl]));
  const docs: Doc[] = rows.map(({ up, file_path, ...r }) => ({ ...r, by: up?.full_name ?? null, url: url.get(file_path) ?? undefined }));

  const [allDesigns, meetings] = await Promise.all([listDesigns(projectId), getTeamMeetings(projectId)]);
  const designs = allDesigns.filter((d) => !d.cancelled && d.status >= 3);
  const auto: AutoDoc[] = designs.map((d) => {
    const last = [...d.events].reverse().find((e) => e.kind === "file");
    return {
      id: d.id, folder: "designs", name: d.title, by: "ماي اي", at: last?.at ?? d.created_at, url: last?.url ?? undefined,
      href: `/projects/${projectId}/committees/${d.committee}?sec=designs&d=${d.id}`,
    };
  });
  for (const m of meetings.filter((x) => x.status === "closed")) {
    auto.push({ id: m.id, folder: "minutes", name: `محضر: ${m.title}`, by: m.kind === "committee" ? committeeOf(m.committee) : KIND_LABEL[m.kind], at: m.closed_at ?? m.starts_at,
      href: `/projects/${projectId}/meetings/${m.id}/print` });
  }
  return { docs, auto };
}
