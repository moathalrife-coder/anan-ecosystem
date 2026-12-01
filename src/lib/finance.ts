/** المالية: البنود والفواتير، الحالات والحسابات المشتركة بين الواجهة والخادم. */
import type { Committee } from "@/lib/team";
import type { Tone } from "@/lib/needs";

export type LineGroup = "committee" | "general" | "type";
export type InvoiceKind = "tax" | "non_tax" | "none";
export type PayMethod = "custody" | "personal" | "org";
export type InvoiceStatus = "pending" | "approved" | "returned" | "rejected" | "cancelled";

export type BudgetHead = { project_id: string; cap: number | null; status: "draft" | "final"; finalized_at: string | null };

export type BudgetLine = {
  id: string;
  project_id: string;
  name: string;
  grp: LineGroup;
  committee: Committee | null;
  planned: number;
  note: string | null;
  sort: number;
};

export type Invoice = {
  id: string;
  project_id: string;
  project_name: string;
  line_id: string;
  committee: Committee | null;
  vendor: string;
  subtotal: number;
  vat: number;
  total: number;
  kind: InvoiceKind;
  no_doc_reason: string | null;
  pay_method: PayMethod;
  payer_id: string | null;
  spent_on: string | null;
  file_path: string | null;
  file_name: string | null;
  note: string | null;
  status: InvoiceStatus;
  decision_note: string | null;
  created_by: string | null;
  decided_at: string | null;
  created_at: string;
  creator?: { full_name: string } | null;
  line?: { name: string } | null;
  url?: string | null;
};

export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  pending: { label: "بانتظار المحاسب", tone: "warning" },
  approved: { label: "معتمدة", tone: "success" },
  returned: { label: "مُعادة للتصحيح", tone: "danger" },
  rejected: { label: "مرفوضة", tone: "danger" },
  cancelled: { label: "مسحوبة", tone: "neutral" },
};

export const INVOICE_KIND: Record<InvoiceKind, string> = { tax: "فاتورة ضريبية", non_tax: "فاتورة غير ضريبية", none: "بدون فاتورة" };
export const PAY_METHOD: Record<PayMethod, string> = { custody: "من العهدة", personal: "دفعتها شخصياً", org: "من المؤسسة مباشرة" };
export const PAY_HINT: Record<PayMethod, string> = {
  custody: "تُخصم من عهدتك حين تُعتمد.",
  personal: "تُضاف لمستحقاتك وتُصرف بعد اعتماد المحاسب.",
  org: "دفعتها المؤسسة للجهة مباشرة.",
};
export const NO_DOC_REASONS = ["بائع لا يصدر فواتير (بسطة، سوق شعبي)", "فُقدت الفاتورة", "دفع إلكتروني بدون فاتورة"];
export const VAT_RATE = 0.15;

/** المحجوز (قيد المراجعة) والمصروف (المعتمد) والمتبقي لكل بند */
export type LineSums = Record<string, { reserved: number; spent: number }>;
export function lineTotals(lines: BudgetLine[], invoices: Invoice[], sums?: LineSums) {
  return lines.map((l) => {
    const mine = invoices.filter((i) => i.line_id === l.id);
    const reserved = sums ? sums[l.id]?.reserved ?? 0 : sum(mine.filter((i) => i.status === "pending").map((i) => i.total));
    const spent = sums ? sums[l.id]?.spent ?? 0 : sum(mine.filter((i) => i.status === "approved").map((i) => i.total));
    const remaining = Number(l.planned) - reserved - spent;
    const pct = Number(l.planned) > 0 ? Math.round(((reserved + spent) / Number(l.planned)) * 100) : reserved + spent > 0 ? 100 : 0;
    return { ...l, planned: Number(l.planned), reserved, spent, remaining, pct };
  });
}
export type LineTotals = ReturnType<typeof lineTotals>[number];

export const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + Number(b), 0) * 100) / 100;

/** السليمة تدخل الاعتماد الجماعي: لها صورة، وليست «بدون فاتورة»، وبلا ملاحظة، ولا تتجاوز بندها */
export function isClean(i: Invoice, lineRemaining: number | undefined) {
  return !!i.file_path && i.kind !== "none" && !i.note && (lineRemaining ?? 0) >= 0;
}

/** ما يلفت نظر المحاسب في الفاتورة قبل قراره */
export function invoiceWarnings(i: Invoice, lineRemaining: number | undefined) {
  const w: string[] = [];
  if (i.kind === "none") w.push(`بدون فاتورة: ${i.no_doc_reason ?? ""}`);
  if (!i.file_path) w.push("لا صورة مرفقة");
  if (i.note) w.push(`ملاحظة الرافع: ${i.note}`);
  if ((lineRemaining ?? 0) < 0) w.push("تتجاوز المتبقي في بندها");
  if (i.kind === "tax" && Math.abs(Number(i.vat) - Number(i.subtotal) * VAT_RATE) > 1) w.push("الضريبة لا تساوي ١٥٪ من المبلغ");
  return w;
}

/** من يعتمد الفواتير (كما في الخادم): المحاسب، ومن مُنح «اعتماد الفواتير»، ومدير المشاريع */
export function canApproveInvoices(u: { roles: readonly string[]; grants: readonly string[] }) {
  return u.roles.includes("accountant") || u.roles.includes("project_manager") || u.grants.includes("approve_invoices");
}

// ---------------------------------------------------------------- العهد والمناقلات

export type CustodyAccount = {
  holder_id: string;
  holder_name: string;
  project_id: string | null;
  project_name: string | null;
  section: string | null;
  received: number;
  sent: number;
  spent: number;
  settled: number;
  balance: number;
  pending_in: number;
  pending_out: number;
  last_at: string | null;
};

export type TransferStatus = "pending" | "received" | "rejected" | "cancelled";
export type CustodyTransfer = {
  id: string;
  from_id: string | null;
  from_project: string | null;
  to_id: string;
  project_id: string | null;
  amount: number;
  purpose: string;
  note: string | null;
  file_path: string | null;
  file_name: string | null;
  status: TransferStatus;
  reply_note: string | null;
  created_by: string | null;
  created_at: string;
  answered_at: string | null;
  sender?: { full_name: string } | null;
  receiver?: { full_name: string } | null;
  project?: { name: string } | null;
  url?: string | null;
};

export const TRANSFER_STATUS: Record<TransferStatus, { label: string; tone: Tone }> = {
  pending: { label: "بانتظار الاستلام", tone: "warning" },
  received: { label: "مستلمة", tone: "success" },
  rejected: { label: "لم تُستلم", tone: "danger" },
  cancelled: { label: "مسحوبة", tone: "neutral" },
};
export const CUSTODY_PURPOSES = ["عهدة المرحلة للفصل", "عهدة المشروع", "مصروفات اللجنة", "مشتريات لقاء", "طوارئ"];

export type MoveStatus = "pending" | "approved" | "rejected" | "cancelled";
export type BudgetMove = {
  id: string;
  project_id: string;
  from_line: string;
  to_line: string;
  amount: number;
  reason: string;
  status: MoveStatus;
  decision_note: string | null;
  requested_by: string | null;
  created_at: string;
  decided_at: string | null;
  requester?: { full_name: string } | null;
};
export const MOVE_STATUS: Record<MoveStatus, { label: string; tone: Tone }> = {
  pending: { label: "بانتظار الاعتماد", tone: "warning" },
  approved: { label: "معتمدة", tone: "success" },
  rejected: { label: "مرفوضة", tone: "danger" },
  cancelled: { label: "مسحوبة", tone: "neutral" },
};
export const EMERGENCY_LINE = "الطوارئ";

/** من يصدر عهدة من الخزينة ويسوّي: المحاسب ومدير المشاريع */
export function canManageCustody(u: { roles: readonly string[] }) {
  return u.roles.includes("accountant") || u.roles.includes("project_manager");
}
