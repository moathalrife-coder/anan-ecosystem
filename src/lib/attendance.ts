import type { Health } from "@/lib/participants";

export type AttState = "present" | "absent" | "late";
export type Marks = Record<string, AttState | null>;

export const ATT: Record<AttState, { label: string; on: string; tone: "success" | "danger" | "warning" }> = {
  present: { label: "حاضر", on: "bg-success-bg text-success border-success", tone: "success" },
  absent: { label: "غائب", on: "bg-danger-bg text-danger border-danger", tone: "danger" },
  late: { label: "متأخر", on: "bg-warning-bg text-warning border-warning", tone: "warning" },
};
export const ATT_KEYS: AttState[] = ["present", "absent", "late"];

export type FieldMeeting = {
  id: string;
  n: number;
  meeting_date: string;
  start_min: number;
  end_min: number;
  prep_min: number;
  close_min: number;
  place: string | null;
  own_program: boolean;
  held_at: string | null;
};
export type FieldSegment = { id: string; meeting_id: string | null; title: string; duration_min: number; committee: string | null };
export type FieldKid = { id: string; name: string; age: number | null; group_id: string | null; health: Health | null; diet: string | null };
export type FieldGroup = { id: string; name: string; supervisor_id: string | null; supervisor: string | null };
export type FieldNote = { id: string; participant_id: string; meeting_id: string | null; body: string; by: string; mine: boolean; at: string };
export type FieldTask = {
  id: string;
  title: string;
  committee: string | null;
  due_on: string | null;
  status: string;
  stage: "planning" | "prep" | "execution" | "closing" | null;
  meeting_id: string | null;
  assignee_id: string;
  assignee: string | null;
  /** تُنجز بضغطة: مخرجها تأكيد فقط */
  quick: boolean;
};

/** برنامج اللقاء بأوقاته: يبدأ من وقت اللقاء ويتتابع */
export function timeline(m: FieldMeeting, segs: FieldSegment[]) {
  const own = segs.filter((s) => s.meeting_id === m.id);
  const list = m.own_program ? own : segs.filter((s) => s.meeting_id === null);
  let t = m.start_min;
  return list.map((s) => {
    const row = { ...s, from: t, to: t + s.duration_min };
    t += s.duration_min;
    return row;
  });
}

/** الفقرة الحالية والتالية بدقائق الرياض الآن */
export function nowNext(rows: ReturnType<typeof timeline>, nowMin: number) {
  const now = rows.find((r) => r.from <= nowMin && nowMin < r.to) ?? null;
  const next = rows.find((r) => r.from > nowMin) ?? null;
  return { now, next };
}

export const riyadhMinutes = (d: Date) => {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const h = Number(p.find((x) => x.type === "hour")?.value ?? 0) % 24;
  return h * 60 + Number(p.find((x) => x.type === "minute")?.value ?? 0);
};

/** نسبة الحضور (المتأخر حاضر) */
export const rate = (states: (AttState | null | undefined)[]) => {
  const marked = states.filter(Boolean);
  return marked.length ? Math.round((marked.filter((s) => s !== "absent").length / marked.length) * 100) : null;
};

/** حفظ التعديلات على الجهاز حين ينقطع الاتصال */
const KEY = (meeting: string) => `anan-att:${meeting}`;
export function loadQueue(meeting: string): Marks {
  try {
    const v = JSON.parse(localStorage.getItem(KEY(meeting)) ?? "{}");
    return v && typeof v === "object" ? (v as Marks) : {};
  } catch {
    return {};
  }
}
export function saveQueue(meeting: string, q: Marks) {
  try {
    if (Object.keys(q).length) localStorage.setItem(KEY(meeting), JSON.stringify(q));
    else localStorage.removeItem(KEY(meeting));
  } catch {
    /* التخزين غير متاح: يبقى في الذاكرة */
  }
}

/* ---------------------------------------------------------------- مخازن المتصفح */
const EMPTY: Record<string, Marks> = {};
const listeners = new Set<() => void>();
let cache: Record<string, Marks> | null = null;

function readAll(): Record<string, Marks> {
  if (cache) return cache;
  const out: Record<string, Marks> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith("anan-att:")) out[k.slice(9)] = loadQueue(k.slice(9));
    }
  } catch {
    /* التخزين غير متاح */
  }
  cache = out;
  return out;
}

/** طابور الحضور غير المرسل، لكل لقاء */
export const queueStore = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
  get: () => readAll(),
  server: () => EMPTY,
  set(meeting: string, q: Marks) {
    const next = { ...readAll() };
    if (Object.keys(q).length) next[meeting] = q;
    else delete next[meeting];
    cache = next;
    saveQueue(meeting, q);
    listeners.forEach((f) => f());
  },
};

/** حالة الاتصال */
export const onlineStore = {
  subscribe(fn: () => void) {
    window.addEventListener("online", fn);
    window.addEventListener("offline", fn);
    return () => { window.removeEventListener("online", fn); window.removeEventListener("offline", fn); };
  },
  get: () => navigator.onLine,
  server: () => true,
};

/** الدقيقة الحالية (تتحدث كل نصف دقيقة) */
export const clockStore = {
  subscribe(fn: () => void) {
    const t = setInterval(fn, 30_000);
    return () => clearInterval(t);
  },
  get: () => Math.floor(Date.now() / 60_000),
};
