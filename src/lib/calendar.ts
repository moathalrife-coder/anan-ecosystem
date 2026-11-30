import type { IconName, Section } from "@/lib/roles";

/** نوع الحدث في التقويم العام */
export type CalKind = "meeting" | "team" | "start" | "end" | "holiday" | "exams" | "occasion" | "other" | "term";
export type CalGroup = "meetings" | "team" | "projects" | "school";

export type CalItem = {
  id: string;
  kind: CalKind;
  date: string; // YYYY-MM-DD
  endDate: string | null; // للأحداث الممتدة
  title: string;
  time: string | null;
  min: number | null; // للترتيب داخل اليوم
  projectId: string | null;
  projectName: string | null;
  section: Section | null;
  href: string | null;
};

export const CAL_GROUPS: { key: CalGroup; label: string; icon: IconName; dot: string }[] = [
  { key: "meetings", label: "لقاءات البرامج", icon: "calendar", dot: "bg-blue" },
  { key: "team", label: "اجتماعات الفرق", icon: "chat", dot: "bg-orange" },
  { key: "projects", label: "بداية ونهاية المشاريع", icon: "flag", dot: "bg-success" },
  { key: "school", label: "التقويم الدراسي", icon: "book", dot: "bg-line-strong" },
];

export const groupOf = (k: CalKind): CalGroup =>
  k === "meeting" ? "meetings" : k === "team" ? "team" : k === "start" || k === "end" ? "projects" : "school";

export const KIND_LABEL: Record<CalKind, string> = {
  meeting: "لقاء", team: "اجتماع فريق", start: "بداية مشروع", end: "نهاية مشروع",
  holiday: "إجازة", exams: "اختبارات", occasion: "مناسبة", other: "تقويم", term: "فصل دراسي",
};

export const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** «2027-01» → أول يوم وآخر يوم في الشهر */
export function monthRange(m: string): { from: string; to: string; y: number; mo: number } {
  const [y, mo] = m.split("-").map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  return { from: `${y}-${pad(mo)}-01`, to: `${y}-${pad(mo)}-${pad(last)}`, y, mo };
}

export function shiftMonth(m: string, d: number): string {
  const [y, mo] = m.split("-").map(Number);
  const t = new Date(Date.UTC(y, mo - 1 + d, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
}

export const todayRiyadh = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());

export function validMonth(s: string | string[] | undefined): string | null {
  return typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : null;
}

export const minLabel = (m: number) => {
  const h = Math.floor(m / 60) % 24;
  const mm = String(m % 60).padStart(2, "0");
  return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h < 12 ? "ص" : "م"}`;
};

/** الأحداث التي تقع في يوم معيّن (تشمل الممتدة) */
export const onDay = (items: CalItem[], day: string) =>
  items.filter((i) => i.date === day || (i.endDate !== null && i.date <= day && i.endDate >= day));
