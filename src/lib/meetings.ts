import type { IconName } from "@/lib/roles";
import type { Committee, Output } from "@/lib/team";

export type MeetingKind = "prep" | "committee" | "review" | "urgent";
export type Attendance = "present" | "excused" | "absent";

export const KINDS: { key: MeetingKind; label: string }[] = [
  { key: "prep", label: "تحضيري" },
  { key: "committee", label: "اجتماع لجنة" },
  { key: "review", label: "تقييم بعد لقاء" },
  { key: "urgent", label: "طارئ" },
];
export const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.key, k.label])) as Record<MeetingKind, string>;

export const ATTENDANCE: { key: Attendance; label: string }[] = [
  { key: "present", label: "حضر" },
  { key: "excused", label: "اعتذر" },
  { key: "absent", label: "غاب" },
];

export const REC_CATEGORIES = ["التخطيط", "اللجان", "المالية", "التواصل مع الأهالي", "التشغيل الميداني"];

export type Invitee = { user_id: string; name: string; attendance: Attendance | null };
export type MeetingItem = {
  id: string;
  kind: "decision" | "recommendation";
  body: string;
  category: string | null;
  to_knowledge: boolean;
  created_at: string;
  task: { id: string; status: string; due_on: string | null; assignee_id: string; assignee: string; outputs: Output[]; committee: Committee | null } | null;
};
export type TeamMeeting = {
  id: string;
  title: string;
  kind: MeetingKind;
  committee: Committee | null;
  program_meeting_id: string | null;
  starts_at: string;
  duration_min: number;
  remote: boolean;
  place: string | null;
  agenda: string[];
  notes: string | null;
  status: "scheduled" | "closed" | "cancelled";
  closed_at: string | null;
  invitees: Invitee[];
  items: MeetingItem[];
};

export type MState = "upcoming" | "today" | "missing" | "closed" | "cancelled";
export const M_STATE: Record<MState, { label: string; tone: "info" | "warning" | "success" | "neutral" }> = {
  upcoming: { label: "قادم", tone: "info" },
  today: { label: "اليوم", tone: "warning" },
  missing: { label: "المحضر ناقص", tone: "warning" },
  closed: { label: "مغلق", tone: "success" },
  cancelled: { label: "ملغى", tone: "neutral" },
};

const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date(iso));

export function meetingState(m: Pick<TeamMeeting, "status" | "starts_at">, now: Date): MState {
  if (m.status === "closed") return "closed";
  if (m.status === "cancelled") return "cancelled";
  const today = dayOf(now.toISOString());
  const d = dayOf(m.starts_at);
  if (d === today) return "today";
  return new Date(m.starts_at) < now ? "missing" : "upcoming";
}

export type DState = "open" | "late" | "done" | "cancelled" | "review";
export const D_STATE: Record<DState, { label: string; tone: "info" | "danger" | "success" | "neutral" | "warning" }> = {
  open: { label: "مفتوح", tone: "info" },
  late: { label: "متأخر", tone: "danger" },
  review: { label: "بانتظار المراجعة", tone: "warning" },
  done: { label: "منفذ", tone: "success" },
  cancelled: { label: "ملغى", tone: "neutral" },
};
export function decisionState(t: MeetingItem["task"], today: string): DState {
  if (!t || t.status === "cancelled") return "cancelled";
  if (t.status === "done") return "done";
  if (t.status === "review") return "review";
  return t.due_on && t.due_on < today ? "late" : "open";
}

export const placeIcon = (remote: boolean): IconName => (remote ? "link" : "home");

/** وقت الرياض بصيغة 12 ساعة */
export const timeOf = (iso: string) =>
  new Intl.DateTimeFormat("ar-SA-u-nu-latn", { timeZone: "Asia/Riyadh", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
export const dateParts = (iso: string) => {
  const d = new Date(iso);
  return {
    day: new Intl.DateTimeFormat("en-u-nu-latn", { timeZone: "Asia/Riyadh", day: "numeric" }).format(d),
    mon: new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { timeZone: "Asia/Riyadh", month: "long" }).format(d),
  };
};
/** تحويل تاريخ ووقت محلي (الرياض) إلى ISO */
export const riyadhISO = (date: string, time: string) => `${date}T${time}:00+03:00`;
export const riyadhInput = (iso: string) => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(iso));
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour")}:${g("minute")}` };
};
