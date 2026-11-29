/** الاحتياجات وطلبات التصميم: الحالات والخيارات المشتركة بين الواجهة والخادم. */
import type { Committee } from "@/lib/team";

export type NeedStatus = "new" | "reserved" | "to_buy" | "bought" | "lend" | "delivered" | "returned" | "rejected" | "cancelled";
export type NeedSource = "warehouse" | "purchase" | "lend";
export type Tone = "neutral" | "info" | "warning" | "danger" | "success";

export type Need = {
  id: string;
  project_id: string;
  project_name: string;
  committee: Committee;
  title: string;
  qty: number;
  unit: string;
  meeting_id: string | null;
  note: string | null;
  source: NeedSource;
  wh_item: string | null;
  status: NeedStatus;
  cost: number | null;
  decision_note: string | null;
  requested_by: string | null;
  created_at: string;
  requester?: { full_name: string } | null;
};

export type StockItem = { id: string; name: string; unit: string; location: string | null; qty: number; available: number; notes: string | null };

export const NEED_STATUS: Record<NeedStatus, { label: string; tone: Tone }> = {
  new: { label: "بانتظار المعالجة", tone: "info" },
  reserved: { label: "محجوز من المستودع", tone: "success" },
  to_buy: { label: "بانتظار الشراء", tone: "warning" },
  bought: { label: "تم الشراء", tone: "success" },
  lend: { label: "استعارة", tone: "info" },
  delivered: { label: "مُسلَّم", tone: "success" },
  returned: { label: "أُرجع للمستودع", tone: "neutral" },
  rejected: { label: "مرفوض", tone: "danger" },
  cancelled: { label: "ملغى", tone: "neutral" },
};

export const NEED_SOURCE: Record<NeedSource, string> = { warehouse: "المستودع", purchase: "شراء", lend: "استعارة أو رعاية" };
export const UNITS = ["قطعة", "علبة", "كرتون", "جهاز", "طقم", "كيس", "لتر"];
export const OPEN_NEED: NeedStatus[] = ["new", "to_buy"];
export const READY_NEED: NeedStatus[] = ["reserved", "bought", "lend", "delivered", "returned"];

/** الإجراءات الممكنة للمعالج حسب الحالة */
export function needActions(n: Need): { key: string; label: string }[] {
  const a: { key: string; label: string }[] = [];
  if (n.status === "new" || n.status === "to_buy") a.push({ key: "reserve", label: "حجز من المستودع" });
  if (n.status === "new") a.push({ key: "buy", label: "شراء" });
  if (n.status === "to_buy") a.push({ key: "bought", label: "تسجيل الشراء" });
  if (n.status === "new" || n.status === "to_buy") a.push({ key: "lend", label: "استعارة" });
  if (["reserved", "bought", "lend"].includes(n.status)) a.push({ key: "deliver", label: "تسليم للجنة" });
  if (n.status === "delivered" && n.source === "warehouse") a.push({ key: "return", label: "إرجاع للمستودع" });
  if (["new", "to_buy", "reserved"].includes(n.status)) a.push({ key: "reject", label: "رفض" });
  return a;
}

// ---------------------------------------------------------------- التصميم
export const DESIGN_STEPS = ["لم يبدأ", "قيد التصميم", "نموذج أولي", "نهائي معتمد", "قيد الطباعة", "طُبع"];
export const DESIGN_KINDS = ["بوستر", "إعلان", "شرائح عرض", "بطاقات نشاط", "شهادات", "لوحة أو بنر", "أخرى"];
export const MATERIALS = ["ورق عادي", "ورق مقوّى", "ملصق", "بنر قماش", "رول أب"];
export const PRINTERS = ["مطبعة معتمدة لدى عنان", "طباعة داخلية"];

export type DesignEvent = {
  id: string;
  kind: "note" | "status" | "file";
  body: string | null;
  status: number | null;
  file_path: string | null;
  file_name: string | null;
  at: string;
  by: { full_name: string } | null;
  url?: string | null;
};
export type Design = {
  id: string;
  project_id: string;
  project_name: string;
  committee: Committee;
  title: string;
  kind: string;
  meeting_id: string | null;
  size: string | null;
  due_on: string | null;
  printed: boolean;
  copies: number | null;
  material: string | null;
  printer: string | null;
  details: string | null;
  status: number;
  cancelled: boolean;
  created_at: string;
  events: DesignEvent[];
};

export function designTone(d: Pick<Design, "status" | "printed" | "cancelled">): Tone {
  if (d.cancelled) return "neutral";
  if (d.status === 2) return "warning";
  if ((!d.printed && d.status >= 3) || d.status === 5) return "success";
  return d.status === 0 ? "neutral" : "info";
}
export const designWord = (d: Pick<Design, "status" | "cancelled">) => (d.cancelled ? "ملغى" : DESIGN_STEPS[d.status]);
/** المسار: الرقمي ينتهي عند «نهائي معتمد» */
export const designSteps = (printed: boolean) => (printed ? DESIGN_STEPS : DESIGN_STEPS.slice(0, 4));
