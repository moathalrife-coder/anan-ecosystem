import type { IconName } from "@/lib/roles";

/** الملف التسويقي كما يُخزَّن (marketing_files) */
export type Guest = { name: string | null; bio: string | null; photo: string | null };
export type Visit = { name: string | null; note: string | null; photo: string | null };
export type Crew = { user_id: string; role: string | null; bio: string | null; photo: string | null };
export type Extra = { title: string; kind: string | null };
export type MarketingFile = {
  tagline: string | null;
  goals: string[];
  activities: string[];
  has_guests: boolean | null;
  guests: Guest[];
  visits: Visit[];
  destination: { city: string | null; note: string | null; photo: string | null } | null;
  team: Crew[];
  price: number | null;
  old_price: number | null;
  discount_until: string | null;
  reg_from: string | null;
  reg_to: string | null;
  seats: number | null;
  store_url: string | null;
  extras: Extra[];
  output: Output | null;
  design_request_id: string | null;
  completed_at: string | null;
};
export type Output = "auto" | "designer" | "both";

export const EMPTY_FILE: MarketingFile = {
  tagline: null, goals: [], activities: [], has_guests: null, guests: [], visits: [], destination: null, team: [],
  price: null, old_price: null, discount_until: null, reg_from: null, reg_to: null, seats: null, store_url: null,
  extras: [], output: null, design_request_id: null, completed_at: null,
};

export type ElKey = "name" | "goals" | "acts" | "guests" | "visits" | "dest" | "dates" | "team" | "reg" | "contact" | "extras";

/** عناصر الملف: [المفتاح، الاسم، الأيقونة، المصدر، مطلوب؟] */
export const ELEMENTS: { key: ElKey; label: string; icon: IconName; source: string; required: boolean }[] = [
  { key: "name", label: "الاسم والعبارة التسويقية", icon: "id-card", source: "الاسم من البطاقة", required: true },
  { key: "goals", label: "الأهداف بلغة ولي الأمر", icon: "idea", source: "من البطاقة", required: true },
  { key: "acts", label: "الفقرات الرئيسية", icon: "checklist", source: "من الجدول", required: true },
  { key: "guests", label: "الضيوف", icon: "users", source: "يدوي", required: false },
  { key: "visits", label: "الزيارات", icon: "camera", source: "يدوي", required: false },
  { key: "dest", label: "الوجهة", icon: "flight", source: "للرحلات", required: true },
  { key: "dates", label: "مواعيد اللقاءات", icon: "calendar", source: "من الجدول", required: true },
  { key: "team", label: "طاقم البرنامج", icon: "user", source: "من الفريق", required: true },
  { key: "reg", label: "السعر والتسجيل", icon: "coins", source: "يدوي حتى ربط المتجر", required: true },
  { key: "contact", label: "التواصل والحسابات", icon: "phone", source: "من الإعدادات", required: true },
  { key: "extras", label: "إضافات جاذبة", icon: "star", source: "يدوي", required: false },
];

export const EXTRA_KINDS = ["ميزة", "رقم أو إحصائية", "شهادة ولي أمر", "صورة من موسم سابق", "فيديو أو رابط"];

export const OUTPUTS: { key: Output; label: string; icon: IconName; hint: string }[] = [
  { key: "auto", label: "تصميم تلقائي بهوية عنان", icon: "idea", hint: "يخرج فوراً من بيانات المشروع ملف PDF جاهزاً للنشر. مناسب لأغلب المشاريع." },
  { key: "designer", label: "إرسال لماي اي", icon: "image", hint: "لمشروع يحتاج تصميماً خاصاً: يصل ماي اي طلب تصميم فيه بيانات الملف كاملة." },
  { key: "both", label: "الاثنان", icon: "check", hint: "تعلن بالتصميم التلقائي الآن، ويُستبدل بتصميم ماي اي حين يجهز." },
];

// ---------------------------------------------------------------- المستندات
export type Folder = "contracts" | "letters" | "designs" | "quotes" | "minutes" | "reports" | "other";
export type Vis = "team" | "leadership" | "leaders";

export const FOLDERS: { key: Folder; label: string; icon: IconName; note?: string }[] = [
  { key: "contracts", label: "العقود والاتفاقيات", icon: "text" },
  { key: "letters", label: "الخطابات والتصاريح", icon: "pdf" },
  { key: "designs", label: "التصاميم المعتمدة", icon: "image", note: "تدخل تلقائياً عند اعتماد التصميم" },
  { key: "quotes", label: "العروض والأسعار", icon: "coins" },
  { key: "minutes", label: "المحاضر", icon: "chat", note: "تدخل تلقائياً عند إغلاق المحضر" },
  { key: "reports", label: "التقارير", icon: "chart" },
  { key: "other", label: "أخرى", icon: "archive" },
];

export const VIS: Record<Vis, { label: string; hint: string; icon: IconName }> = {
  team: { label: "كل الفريق", hint: "يراه كل من في فريق المشروع.", icon: "users" },
  leadership: { label: "القيادة فقط", hint: "قائد المشروع ومسؤولو اللجان ومن فوقهم.", icon: "id-card" },
  leaders: { label: "قائد المشروع ومن فوقه", hint: "للمستندات الحساسة مثل العقود المالية.", icon: "lock" },
};

export type Doc = {
  id: string;
  folder: Folder;
  name: string;
  file_name: string;
  size_bytes: number | null;
  visibility: Vis;
  expires_on: string | null;
  previous_id: string | null;
  superseded: boolean;
  uploaded_by: string | null;
  created_at: string;
  by: string | null;
  url?: string;
};

/** مستند دخل تلقائياً من قسم آخر (التصاميم المعتمدة) */
export type AutoDoc = { id: string; folder: Folder; name: string; by: string; at: string; url?: string; href: string };

export const sizeLabel = (b: number | null) =>
  b == null ? "" : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} ك.ب` : `${(b / 1024 / 1024).toFixed(1)} م.ب`;

/** أيام حتى انتهاء المستند (سالب = انتهى) */
export function daysLeft(d: string | null, today: string) {
  if (!d) return null;
  return Math.round((Date.parse(d) - Date.parse(today)) / 86400000);
}

/** العدد بصيغة عربية سليمة: [مفرد، مثنى، جمع 3-10، تمييز 11+] */
export function arCount(n: number, [one, two, few, many]: [string, string, string, string]) {
  return n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;
}
