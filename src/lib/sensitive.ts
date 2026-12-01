import type { DocKind } from "@/lib/data/sensitive";

export const DOC_KIND_LABEL: Record<DocKind, string> = {
  national_id: "الهوية أو الإقامة",
  passport: "الجواز",
  other: "وثيقة أخرى",
};

/** الآيبان مقسوماً كل أربعة رموز ليسهل قراءته */
export const formatIban = (v: string) => v.replace(/\s/g, "").replace(/(.{4})/g, "$1 ").trim();

/** إخفاء أغلب الرقم في القوائم (يبقى آخر أربعة) */
export const maskTail = (v: string) => (v.length <= 4 ? v : `•••• ${v.slice(-4)}`);
