import type { Committee } from "@/lib/team";
import { PLAN_PARTS, type FieldDef, type PartDef, type PlanData } from "@/lib/plans";

/** المكتبات المشتركة بين كل المشاريع. تطابق kind في public.library_entries */
export type LibKind = "restaurant" | "consultant" | "activity";

export type LibDef = {
  kind: LibKind;
  label: string;
  desc: string;
  itemLabel: string;
  titleLabel: string;
  fields: FieldDef[];
  /** الجزء الذي يُستخدم فيه العنصر في خطة اللجنة */
  target: { committee: Committee; part: string };
};

const partOf = (c: Committee, k: string) => PLAN_PARTS[c].find((p) => p.key === k)!;
const pick = (c: Committee, k: string, keys: string[]) => partOf(c, k).fields.filter((f) => keys.includes(f.key));

export const LIBS: Record<LibKind, LibDef> = {
  restaurant: {
    kind: "restaurant", label: "دليل المطاعم والموردين", itemLabel: "مطعم", titleLabel: "اسم المطعم أو المورد",
    desc: "دليل مشترك لكل مشاريع عنان، مع تقييم كل مطعم بعد التعامل معه.",
    fields: pick("food", "vendors", ["kind", "city", "phone", "sponsor", "notes"]),
    target: { committee: "food", part: "vendors" },
  },
  consultant: {
    kind: "consultant", label: "دليل المستشارين والمدربين", itemLabel: "مستشار", titleLabel: "الاسم الكامل",
    desc: "يُحفظ فيه كل مستشار ومدرب ويظهر لكل المشاريع القادمة، مع تقييمه من كل مشروع قدّم فيه.",
    fields: [
      ...pick("development", "consultants", ["role", "specialty", "phone", "city"]),
      { key: "bio", label: "نبذة", type: "textarea", placeholder: "خبرته، وما قدّمه سابقاً" },
    ],
    target: { committee: "development", part: "consultants" },
  },
  activity: {
    kind: "activity", label: "مكتبة الأنشطة", itemLabel: "نشاط", titleLabel: "اسم النشاط",
    desc: "كل الألعاب السابقة محفوظة مع تقييمها مهما كان، للاستفادة والتطوير. المكتبة ملك للمؤسسة.",
    fields: pick("events", "events", ["scope", "form", "result", "story", "rules", "stages", "points", "winners"]),
    target: { committee: "events", part: "events" },
  },
};

/** مكتبة كل لجنة (إن وجدت) */
export const LIB_OF: Partial<Record<Committee, LibKind>> = {
  food: "restaurant", development: "consultant", improvement: "consultant", events: "activity",
};

/** تعريف شبيه بجزء خطة لاستخدام نفس نافذة الإدخال */
export const libAsPart = (d: LibDef): PartDef => ({
  key: d.kind, label: d.label, desc: d.desc, itemLabel: d.itemLabel, titleLabel: d.titleLabel, fields: d.fields,
});

export type LibRating = { project_id: string; rating: string; note: string | null; rated_at: string; project: { name: string } | null };
export type LibEntry = {
  id: string; kind: LibKind; title: string; data: PlanData; created_by: string | null; project_id: string | null;
  created_at: string;
  /** صاحب الإضافة: اسمه لقسمه، وإلا «من قسم البنين/البنات» */
  creator: { full_name: string } | null;
  /** المشروع الذي أُضيف منه (يظهر لمن يرى المشروع فقط) */
  origin: { name: string } | null;
  ratings: LibRating[];
  thanks: number;
  thanked: boolean;
};

const SCORE: Record<string, number> = { "أ": 4, "ب": 3, "ج": 2, "د": 1 };
/** متوسط التقييم بالحرف الأقرب */
export function avgRating(rs: LibRating[]): string | null {
  if (rs.length === 0) return null;
  const v = rs.reduce((a, r) => a + (SCORE[r.rating] ?? 0), 0) / rs.length;
  return ["د", "ج", "ب", "أ"][Math.min(3, Math.max(0, Math.round(v) - 1))];
}
export const RATING_TONE: Record<string, "success" | "info" | "warning" | "danger"> = { "أ": "success", "ب": "info", "ج": "warning", "د": "danger" };
