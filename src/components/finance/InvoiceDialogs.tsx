"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Field, FormError, Group, Input, Select, Textarea } from "@/components/settings/form";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import {
  INVOICE_KIND, INVOICE_STATUS, NO_DOC_REASONS, PAY_HINT, PAY_METHOD, VAT_RATE, invoiceWarnings,
  type Invoice, type InvoiceKind, type PayMethod,
} from "@/lib/finance";

export type LineOpt = { id: string; name: string; remaining: number };

/** رفع فاتورة أو تصحيح المعادة: البند، والجهة والمبلغ، والنوع، وطريقة الدفع، والصورة */
export function InvoiceForm({
  projectId, lines, initial, initialLine, pending, error, onClose, onSend,
}: {
  projectId: string;
  lines: LineOpt[];
  initial?: Invoice | null;
  initialLine?: string;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onSend: (fd: FormData) => void;
}) {
  const [line, setLine] = useState(initial?.line_id ?? initialLine ?? (lines.length === 1 ? lines[0].id : ""));
  const [kind, setKind] = useState<InvoiceKind>(initial?.kind ?? "tax");
  const [pay, setPay] = useState<PayMethod>(initial?.pay_method ?? "personal");
  const [subtotal, setSubtotal] = useState(initial ? String(initial.subtotal) : "");
  const [vat, setVat] = useState(initial ? String(initial.vat) : "");
  const [vatTouched, setVatTouched] = useState(!!initial);
  const [reason, setReason] = useState(initial?.no_doc_reason ?? NO_DOC_REASONS[0]);
  const [fileName, setFileName] = useState<string | null>(null);
  const sub = Number(subtotal) || 0;
  const vatNum = kind === "tax" ? (vatTouched ? Number(vat) || 0 : Math.round(sub * VAT_RATE * 100) / 100) : 0;
  const total = sub + vatNum;
  const rem = lines.find((l) => l.id === line)?.remaining;
  const hasFile = !!fileName || !!initial?.file_path;

  return (
    <Modal open onClose={onClose} title={initial ? "تصحيح الفاتورة" : "رفع فاتورة"} subtitle={initial?.decision_note ? `سبب الإعادة: ${initial.decision_note}` : "تصل للمحاسب ليعتمدها."} icon="coins" size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button type="submit" form="inv-form" disabled={pending}>{pending ? "جارٍ الرفع…" : initial ? "إعادة الإرسال" : "رفع للمحاسب"}</Button>
        </>
      }>
      <form id="inv-form" className="flex flex-col gap-3.5" onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set("project", projectId);
        fd.set("vat", String(vatNum));
        if (initial) fd.set("id", initial.id);
        onSend(fd);
      }}>
        <FormError error={error} />
        <Field label="البند" hint={rem !== undefined ? `المتبقي فيه ${formatSAR(rem)}` : undefined}>
          <Select name="line" value={line} onChange={(e) => setLine(e.target.value)} required>
            <option value="">اختر البند</option>
            {lines.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </Select>
        </Field>
        <Field label="الجهة" hint="اسم المحل أو المورّد كما في الفاتورة.">
          <Input name="vendor" defaultValue={initial?.vendor ?? ""} required minLength={2} maxLength={120} />
        </Field>

        <Group label="نوع المستند">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(INVOICE_KIND) as InvoiceKind[]).map((k) => (
              <Pill key={k} on={kind === k} onClick={() => setKind(k)}>{INVOICE_KIND[k]}</Pill>
            ))}
          </div>
          <input type="hidden" name="kind" value={kind} />
        </Group>
        {kind === "none" && (
          <Field label="سبب عدم وجود فاتورة">
            <Select name="reason" value={reason} onChange={(e) => setReason(e.target.value)}>
              {[...new Set([...NO_DOC_REASONS, reason])].map((r) => <option key={r} value={r}>{r}</option>)}
            </Select>
          </Field>
        )}

        <div className={`grid gap-3 ${kind === "tax" ? "sm:grid-cols-2" : ""}`}>
          <Field label={kind === "tax" ? "المبلغ قبل الضريبة (ريال)" : "المبلغ (ريال)"}>
            <Input name="subtotal" type="number" inputMode="decimal" min={0} step="0.01" value={subtotal} onChange={(e) => setSubtotal(e.target.value)} required />
          </Field>
          {kind === "tax" && (
            <Field label="الضريبة (ريال)" hint={vatTouched ? undefined : "تُحسب ١٥٪ تلقائياً، وعدّلها إن اختلفت."}>
              <Input type="number" inputMode="decimal" min={0} step="0.01" value={vatTouched ? vat : String(vatNum || "")}
                onChange={(e) => { setVatTouched(true); setVat(e.target.value); }} />
            </Field>
          )}
        </div>
        <div className="flex items-center justify-between rounded-[12px] bg-soft px-3.5 py-3">
          <span className="text-[14px] text-muted">الإجمالي</span>
          <span className="font-display font-semibold text-[20px]">{formatSAR(total)}</span>
        </div>
        {rem !== undefined && total > rem && (
          <div role="status" className="rounded-[12px] bg-warning-bg text-warning px-3.5 py-3 text-[14px]">
            الإجمالي أكبر من المتبقي في البند. تُرفع، لكن المحاسب يراجعها وحدها.
          </div>
        )}

        <Group label="الدفع" hint={PAY_HINT[pay]}>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PAY_METHOD) as PayMethod[]).map((k) => (
              <Pill key={k} on={pay === k} onClick={() => setPay(k)}>{PAY_METHOD[k]}</Pill>
            ))}
          </div>
          <input type="hidden" name="pay" value={pay} />
        </Group>
        <Field label="تاريخ الصرف">
          <Input name="spent_on" type="date" defaultValue={initial?.spent_on ?? new Date().toISOString().slice(0, 10)} />
        </Field>

        <Field label={kind === "none" ? "إثبات بديل (اختياري)" : "صورة الفاتورة"}
          hint={initial?.file_name && !fileName ? `المرفق الحالي: ${initial.file_name}. ارفع صورة جديدة لاستبداله.` : "صوّرها بالجوال أو ارفع صورة أو PDF، حتى 10 ميغابايت."}>
          <span className={`flex items-center gap-3 rounded-[12px] border border-dashed px-3.5 min-h-14 cursor-pointer ${hasFile ? "border-blue bg-blue-tint" : "border-line-strong"}`}>
            <Icon name={fileName ? "check" : "camera"} size={20} className="text-blue flex-none" />
            <span className="flex-1 min-w-0 font-normal text-[14px] break-words">{fileName ?? "اختر صورة أو التقطها"}</span>
            <input type="file" name="file" accept="image/*,application/pdf" capture="environment" className="sr-only"
              required={kind !== "none" && !initial?.file_path}
              onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)} />
          </span>
        </Field>
        <Field label="ملاحظة للمحاسب (اختياري)" hint="أي ملاحظة تجعل الفاتورة تُراجع وحدها، لا مع الاعتماد الجماعي.">
          <Textarea name="note" defaultValue={initial?.note ?? ""} maxLength={500} />
        </Field>
      </form>
    </Modal>
  );
}

/** تفاصيل فاتورة: لكل من يرى المشروع، ومعها قرار المحاسب أو سحبها أو تصحيحها */
export function InvoiceView({
  inv, remaining, canDecide, mine, showProject = false, pending, error, onClose, onDecide, onCancel, onEdit,
}: {
  inv: Invoice;
  remaining?: number;
  canDecide: boolean;
  mine: boolean;
  showProject?: boolean;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onDecide: (d: "approve" | "return" | "reject", note: string) => void;
  onCancel: () => void;
  onEdit: () => void;
}) {
  const [decision, setDecision] = useState<"approve" | "return" | "reject">("approve");
  const [note, setNote] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const st = INVOICE_STATUS[inv.status];
  const deciding = canDecide && inv.status === "pending";
  const warns = deciding ? invoiceWarnings(inv, remaining) : [];
  const isPdf = inv.file_name?.toLowerCase().endsWith(".pdf");
  const rows: [string, string | null][] = [
    ["المشروع", showProject ? inv.project_name : null],
    ["البند", inv.line?.name ?? null],
    [inv.kind === "tax" ? "قبل الضريبة · الضريبة" : "المبلغ", inv.kind === "tax" ? `${formatSAR(Number(inv.subtotal))} · ${formatSAR(Number(inv.vat))}` : formatSAR(Number(inv.subtotal))],
    ["النوع", inv.kind === "none" ? `${INVOICE_KIND.none}: ${inv.no_doc_reason ?? ""}` : INVOICE_KIND[inv.kind]],
    ["الدفع", PAY_METHOD[inv.pay_method]],
    ["تاريخ الصرف", inv.spent_on ? formatDate(inv.spent_on) : null],
    ["رفعها", `${inv.creator?.full_name ?? ""} · ${formatDateTime(inv.created_at)}`],
    ["المتبقي في البند", deciding && remaining !== undefined ? formatSAR(remaining) : null],
  ];
  const canFix = mine && inv.status === "returned";
  const canCancel = mine && (inv.status === "pending" || inv.status === "returned");

  return (
    <Modal open onClose={onClose} title={inv.vendor} subtitle={formatSAR(Number(inv.total))} icon="coins" size="lg"
      footer={
        <div className="flex flex-wrap justify-between gap-2 w-full">
          <span>
            {canCancel && (confirmCancel ? (
              <Button className="bg-danger! hover:bg-danger!" disabled={pending} onClick={onCancel}>تأكيد سحب الفاتورة</Button>
            ) : (
              <Button variant="ghost" onClick={() => setConfirmCancel(true)}>سحب الفاتورة</Button>
            ))}
          </span>
          <span className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={onClose}>إغلاق</Button>
            {canFix && <Button onClick={onEdit}>تصحيح وإعادة الإرسال</Button>}
            {deciding && (
              <Button disabled={pending || (decision !== "approve" && note.trim().length < 3)} onClick={() => onDecide(decision, note)}>
                {decision === "approve" ? "اعتماد" : decision === "return" ? "إعادة للتصحيح" : "رفض"}
              </Button>
            )}
          </span>
        </div>
      }>
      <FormError error={error} />
      <span className="self-start"><Badge tone={st.tone}>{st.label}</Badge></span>
      {inv.decision_note && (
        <div className={`rounded-[12px] p-3 text-[14px] ${inv.status === "approved" ? "bg-soft" : "bg-danger-bg text-danger"}`}>
          <b>{inv.status === "returned" ? "سبب الإعادة:" : inv.status === "rejected" ? "سبب الرفض:" : "ملاحظة المحاسب:"}</b> {inv.decision_note}
        </div>
      )}
      {warns.length > 0 && (
        <ul className="m-0 p-0 list-none rounded-[12px] bg-warning-bg text-warning px-3.5 py-2.5 flex flex-col gap-1 text-[14px]">
          {warns.map((w) => <li key={w} className="flex gap-2 items-start"><Icon name="warning" size={16} className="mt-1 flex-none" />{w}</li>)}
        </ul>
      )}
      <dl className="m-0 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
        {rows.filter(([, v]) => v).map(([l, v]) => (
          <div key={l} className="flex flex-col min-w-0">
            <dt className="text-[13px] text-muted">{l}</dt>
            <dd className="m-0 text-[15px] break-words">{v}</dd>
          </div>
        ))}
      </dl>
      {inv.note && !deciding && <div className="rounded-[12px] bg-soft p-3 text-[14px]"><b>ملاحظة الرافع:</b> {inv.note}</div>}
      {inv.url ? (
        isPdf ? (
          <a href={inv.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 min-h-11 text-[15px]">
            <Icon name="pdf" size={20} />
            {inv.file_name ?? "ملف الفاتورة"}
          </a>
        ) : (
          <a href={inv.url} target="_blank" rel="noreferrer" className="block rounded-[12px] overflow-hidden border border-line bg-soft" aria-label="فتح صورة الفاتورة بحجمها">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={inv.url} alt={`فاتورة ${inv.vendor}`} className="block w-full max-h-[360px] object-contain" />
          </a>
        )
      ) : inv.file_path ? null : (
        <p className="m-0 text-[14px] text-muted">لا صورة مرفقة.</p>
      )}

      {deciding && (
        <div className="rounded-[12px] border border-line p-3 flex flex-col gap-3">
          <span className="font-semibold text-[14px]">قرارك</span>
          <div className="flex flex-wrap gap-2">
            <Pill on={decision === "approve"} onClick={() => setDecision("approve")}>اعتماد</Pill>
            <Pill on={decision === "return"} onClick={() => setDecision("return")}>إعادة للتصحيح</Pill>
            <Pill on={decision === "reject"} onClick={() => setDecision("reject")}>رفض</Pill>
          </div>
          <Field label={decision === "approve" ? "ملاحظة (اختياري)" : decision === "return" ? "ما المطلوب تصحيحه؟" : "سبب الرفض"}>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </Field>
        </div>
      )}
      {!canDecide && inv.status === "pending" && <p className="m-0 text-[13px] text-muted">القرار للمحاسب.</p>}
    </Modal>
  );
}
