import type { IconName } from "@/lib/roles";

export const MEDIA_KINDS = ["صور", "مونتاج", "تصميم", "تصوير سناب", "إعلان"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const KIND_ICON: Record<MediaKind, IconName> = {
  صور: "image",
  مونتاج: "video",
  تصميم: "image",
  "تصوير سناب": "camera",
  إعلان: "megaphone",
};
export const isKind = (k: unknown): k is MediaKind => MEDIA_KINDS.includes(k as MediaKind);

export type MMeeting = { id: string; n: number; meeting_date: string };
/** متطلب تغطية من خطة الإعلامية المعتمدة */
export type MReq = { id: string; title: string; meeting_id: string | null; kind: MediaKind; count: number; perMeeting: boolean };
export type MItemLite = { id: string; meeting_id: string | null; requirement_id: string | null; kind: string; created_at: string };

/** خانة مطلوبة: متطلب في لقاء (أو للمشروع كاملاً) */
export type Cell = { req: MReq; meeting: MMeeting | null; need: number; have: number; due: boolean };

/** يُحسب المتأخر بعد اللقاء بيومين */
const GRACE = 2;
const addDays = (iso: string, d: number) => {
  const t = new Date(iso + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};

export function toReq(r: { id: string; title: string; meeting_id: string | null; data: Record<string, unknown> | null }): MReq {
  const d = r.data ?? {};
  const n = Math.round(Number(d.count));
  return {
    id: r.id,
    title: r.title,
    meeting_id: r.meeting_id,
    kind: isKind(d.kind) ? d.kind : "صور",
    count: Number.isFinite(n) && n > 0 ? Math.min(n, 500) : 1,
    perMeeting: r.meeting_id !== null || d.every !== "المشروع كاملاً",
  };
}

export function cells(reqs: MReq[], meetings: MMeeting[], items: MItemLite[], today: string): Cell[] {
  const last = meetings.at(-1)?.meeting_date ?? null;
  const out: Cell[] = [];
  for (const r of reqs) {
    const mine = items.filter((i) => i.requirement_id === r.id);
    if (!r.perMeeting) {
      out.push({ req: r, meeting: null, need: r.count, have: Math.min(r.count, mine.length), due: !!last && addDays(last, GRACE) <= today });
      continue;
    }
    for (const m of meetings) {
      if (r.meeting_id && r.meeting_id !== m.id) continue;
      const have = mine.filter((i) => i.meeting_id === m.id).length;
      out.push({ req: r, meeting: m, need: r.count, have: Math.min(r.count, have), due: addDays(m.meeting_date, GRACE) <= today });
    }
  }
  return out;
}

export type MState = "none" | "complete" | "late" | "ongoing";
export const M_STATE: Record<MState, { label: string; tone: "neutral" | "success" | "danger" | "info" }> = {
  none: { label: "بلا متطلبات", tone: "neutral" },
  complete: { label: "مكتمل", tone: "success" },
  late: { label: "متأخر", tone: "danger" },
  ongoing: { label: "جارٍ", tone: "info" },
};

export function summary(cs: Cell[]) {
  const req = cs.reduce((n, c) => n + c.need, 0);
  const done = cs.reduce((n, c) => n + c.have, 0);
  const lateCells = cs.filter((c) => c.due && c.have < c.need);
  const state: MState = req === 0 ? "none" : done >= req ? "complete" : lateCells.length ? "late" : "ongoing";
  return { req, done, pct: req ? Math.round((done / req) * 100) : 0, state, lateCells };
}

export function byKind(cs: Cell[]) {
  return MEDIA_KINDS.map((k) => {
    const s = summary(cs.filter((c) => c.req.kind === k));
    return { kind: k, ...s };
  }).filter((x) => x.req > 0);
}

export const isImage = (mime: string | null, name: string) => (mime ? mime.startsWith("image/") : /\.(jpe?g|png|gif|webp|heic)$/i.test(name));
export const isVideo = (mime: string | null, name: string) => (mime ? mime.startsWith("video/") : /\.(mp4|mov|m4v|webm)$/i.test(name));

/** منذ متى: اليوم، أمس، قبل N أيام */
export function ago(iso: string | null, today: string) {
  if (!iso) return "لم يُرفع شيء";
  const d = new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
  const diff = Math.round((Date.parse(today) - Date.parse(d)) / 86_400_000);
  if (diff <= 0) return "اليوم";
  if (diff === 1) return "أمس";
  if (diff === 2) return "قبل يومين";
  if (diff <= 10) return `قبل ${diff} أيام`;
  return `قبل ${diff} يوماً`;
}
