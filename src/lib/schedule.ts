/** أدوات الجدول: الأوقات بالدقائق من منتصف الليل */

export const DURS = [15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180];
export const PREPS = [0, 30, 45, 60, 90, 120];
export const CLOSES = [0, 15, 30, 45, 60];
/** خيارات الوقت من 6 ص إلى 11:45 م بخطوات ربع ساعة */
export const TIME_OPTS: number[] = Array.from({ length: (24 * 60 - 15 - 360) / 15 + 1 }, (_, i) => 360 + i * 15);
export const END_OPTS: number[] = [...TIME_OPTS.slice(1), 24 * 60];

export function fmtTime(mins: number) {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const pm = h >= 12;
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${m < 10 ? "0" : ""}${m} ${pm ? "م" : "ص"}`;
}

export function durTxt(d: number) {
  if (d <= 0) return "0 دقيقة";
  if (d < 60) return `${d} دقيقة`;
  if (d === 60) return "ساعة";
  if (d === 120) return "ساعتان";
  if (d % 60 === 0) return `${d / 60} ساعات`;
  const h = Math.floor(d / 60);
  return `${h === 1 ? "ساعة" : h === 2 ? "ساعتان" : `${h} ساعات`} و${d % 60} دقيقة`;
}

const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export function dayName(iso: string) {
  return DAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()];
}

export type Window = { start_min: number; end_min: number; prep_min: number; close_min: number };

export type ScheduleRow = Window & {
  base_place: string | null;
  sent_version: number;
  sent_at: string | null;
  changed_since_sent: boolean;
};

export type Meeting = Window & {
  id: string;
  meeting_date: string;
  place: string | null;
  own_program: boolean;
};

export type Segment = {
  id?: string;
  title: string;
  type_id: string | null;
  duration_min: number;
  committee: string | null;
  note: string | null;
};

export type SegmentType = { id: string; title: string; color: string | null };

export const SEND_TO = [
  { key: "members", label: "كل الفريق" },
  { key: "heads", label: "مسؤولو اللجان" },
  { key: "stage_leader", label: "قائد المرحلة" },
] as const;
