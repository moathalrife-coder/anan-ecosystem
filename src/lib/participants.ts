/** المشاركون والمجموعات: الأنواع والتسميات والتوزيع التلقائي (بلا اعتماد على الخادم) */

export type Pay = "paid" | "pending" | "grant";
export type Discount = "full_grant" | "siblings" | "special";
export type PStatus = "active" | "review" | "withdrawn";

export type Health = { condition: string | null; allergy: string | null; meds: string | null; emergency: string | null };

export type Withdraw = {
  reason: string; refund: "refund" | "none" | "unpaid"; amount: number | null;
  method: "store" | "bank" | null; seat: "waitlist" | "vacant"; at: string;
};

export type Participant = {
  id: string;
  name: string;
  age: number | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  pay: Pay;
  discount: Discount | null;
  discount_note: string | null;
  diet: string | null;
  group_id: string | null;
  source: "manual" | "import" | "store";
  status: PStatus;
  review: "duplicate" | "missing" | null;
  review_of: string | null;
  withdraw: Withdraw | null;
  created_at: string;
  /** null = لا يحق للمستخدم رؤيته، أو لا يوجد */
  health: Health | null;
  /** سبق له التسجيل في مشروع آخر */
  returning: boolean;
};

export type PGroup = { id: string; name: string; supervisor_id: string | null; supervisor: string | null; sort: number };

export const PAY: Record<Pay, { label: string; tone: "success" | "warning" | "info" }> = {
  paid: { label: "مدفوع", tone: "success" },
  pending: { label: "بانتظار الدفع", tone: "warning" },
  grant: { label: "منحة أو خصم", tone: "info" },
};
export const DISCOUNT: Record<Discount, string> = { full_grant: "منحة كاملة", siblings: "خصم إخوة", special: "خصم خاص" };
export const SOURCE: Record<Participant["source"], string> = { manual: "يدوي", import: "من ملف", store: "المتجر" };
export const WITHDRAW_REASONS = ["ظرف عائلي", "تعارض مع الدراسة", "لم يناسبه البرنامج", "سبب صحي", "أخرى"];
export const REFUND: Record<Withdraw["refund"], string> = { refund: "استرداد", none: "لا يُسترد", unpaid: "لم يدفع" };
export const SEAT: Record<Withdraw["seat"], string> = { waitlist: "يُعرض لقائمة الانتظار", vacant: "يبقى شاغراً" };
export const REVIEW: Record<"duplicate" | "missing", { label: string; tone: "warning" | "neutral"; hint: string }> = {
  duplicate: { label: "مكرر", tone: "warning", hint: "مسجّل من قبل بنفس الاسم وجوال ولي الأمر" },
  missing: { label: "بيانات ناقصة", tone: "neutral", hint: "العمر أو جوال ولي الأمر غير مدخل" },
};

export const GROUP_COLORS = ["#3560ac", "#1baf7a", "#ec7f1a", "#e87ba4", "#7a5cc7", "#2a9bb5"];

export const hasHealth = (h: Health | null) => !!h && !!(h.condition || h.allergy || h.meds);
export const healthShort = (h: Health | null) => (h ? [h.condition, h.allergy && `حساسية ${h.allergy}`].filter(Boolean).join(" · ") : "");
export const isConfirmed = (p: Participant) => p.status === "active" && (p.pay === "paid" || p.pay === "grant");
export const countLabel = (n: number) => (n === 0 ? "لا أحد" : n === 1 ? "مشارك واحد" : n === 2 ? "مشاركان" : n <= 10 ? `${n} مشاركين` : `${n} مشاركاً`);

export type AutoRules = { age: boolean; newcomers: boolean; siblings: boolean };

/**
 * التوزيع التلقائي: يرجع قائمة لكل مجموعة بمعرفات أعضائها.
 * mode=count: عدد المجموعات n. mode=size: n مشاركين في كل مجموعة تقريباً.
 * تقارب الأعمار: المتقاربون معاً. بدونه تتوزع الأعمار بالتساوي.
 * الجدد: يتوزعون بالتساوي. الإخوة (نفس جوال ولي الأمر): في مجموعات مختلفة ما أمكن.
 */
export function autoDistribute(people: Pick<Participant, "id" | "age" | "guardian_phone" | "returning">[], mode: "count" | "size", n: number, rules: AutoRules): string[][] {
  const total = people.length;
  const k = Math.max(1, Math.min(40, mode === "count" ? Math.round(n) : Math.ceil(total / Math.max(1, Math.round(n)))));
  const cap = Math.ceil(total / k);
  const sorted = [...people].sort((a, b) => (a.age ?? 99) - (b.age ?? 99) || a.id.localeCompare(b.id));
  const out: string[][] = Array.from({ length: k }, () => []);
  const phones: Set<string>[] = Array.from({ length: k }, () => new Set());
  const fresh = Array(k).fill(0);
  sorted.forEach((p, i) => {
    const preferred = Math.min(k - 1, Math.floor(i / cap));
    let best = 0;
    let bestCost = Infinity;
    for (let g = 0; g < k; g++) {
      if (out[g].length >= cap) continue;
      let cost = rules.age ? Math.abs(preferred - g) * 10 : out[g].length;
      if (rules.siblings && p.guardian_phone && phones[g].has(p.guardian_phone)) cost += 1000;
      if (rules.newcomers && !p.returning) cost += fresh[g] * 3;
      if (cost < bestCost) { bestCost = cost; best = g; }
    }
    out[best].push(p.id);
    if (p.guardian_phone) phones[best].add(p.guardian_phone);
    if (!p.returning) fresh[best]++;
  });
  return out;
}

/** ملف CSV يفتحه إكسل بالعربية */
export function toCsv(rows: (string | number | null | undefined)[][]) {
  const esc = (c: string | number | null | undefined) => {
    const s = String(c ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
}

/** حقول الاستيراد ومرادفاتها الشائعة في رؤوس الأعمدة */
export const IMPORT_FIELDS: { key: string; label: string; guess: RegExp }[] = [
  { key: "name", label: "اسم المشارك", guess: /اسم.*(المشارك|الطالب|الابن|الرباعي|الثلاثي)|^الاسم|^اسم$/ },
  { key: "age", label: "العمر", guess: /عمر|السن/ },
  { key: "guardian_name", label: "اسم ولي الأمر", guess: /(اسم).*(ولي|الأب|الام|الأم)/ },
  { key: "guardian_phone", label: "جوال ولي الأمر", guess: /جوال|هاتف|رقم.*(ولي|الأب|التواصل)|واتس/ },
  { key: "pay", label: "حالة الدفع", guess: /دفع|سداد/ },
  { key: "diet", label: "الحاجة الغذائية", guess: /غذائ|أكل|طعام/ },
  { key: "condition", label: "الحالة الصحية", guess: /صحي|مرض|الحالة/ },
  { key: "allergy", label: "الحساسية", guess: /حساسي/ },
  { key: "meds", label: "الأدوية", guess: /دواء|أدوية|ادوية/ },
  { key: "emergency", label: "رقم للطوارئ", guess: /طوارئ/ },
];

/** حالة الدفع من نص في الملف */
export function payFromText(s: string): Pay {
  const t = s.trim();
  if (/منح|إعفاء|اعفاء|مجان/.test(t)) return "grant";
  if (/^(نعم|تم|مدفوع|دفع|paid|yes)/i.test(t)) return "paid";
  return "pending";
}

/** أرقام عربية أو فارسية إلى لاتينية */
export const latinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
