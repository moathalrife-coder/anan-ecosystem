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
  CUSTODY_PURPOSES, EMERGENCY_LINE, MOVE_STATUS, TRANSFER_STATUS,
  type BudgetMove, type CustodyAccount, type CustodyTransfer, type LineTotals,
} from "@/lib/finance";

export type Recipient = { user_id: string; full_name: string; label: string };
export type SendSource = { key: string; source: "org" | "own"; fromProject: string | null; label: string; available: number | null };

/** صف حساب عهدة: صاحبها، وما استلم وصرف، وما في يده */
export function AccountRow({ a, showProject, onOpen }: { a: CustodyAccount; showProject?: boolean; onOpen?: () => void }) {
  const inner = (
    <>
      <span className="flex-1 min-w-0 flex flex-col">
        <span className="text-[15px] font-semibold break-words">{a.holder_name}</span>
        <span className="text-[13px] text-muted">
          {[showProject ? a.project_name ?? "عهدة المرحلة" : null, `استلم ${formatSAR(a.received)}`, a.sent ? `حوّل ${formatSAR(a.sent)}` : null, `صرف بفواتير ${formatSAR(a.spent)}`, a.settled ? `سُوّي ${formatSAR(a.settled)}` : null]
            .filter(Boolean).join(" · ")}
        </span>
        {a.pending_in > 0 && <span className="text-[13px] text-warning">بانتظار الاستلام {formatSAR(a.pending_in)}</span>}
      </span>
      <span className="flex flex-col items-end flex-none">
        <span className={`text-[15px] font-semibold whitespace-nowrap ${a.balance < 0 ? "text-accent-text" : ""}`}>{formatSAR(Math.abs(a.balance))}</span>
        <span className="text-[13px] text-muted">{a.balance < 0 ? "مستحق له" : a.balance === 0 && a.received > 0 ? "مسوّاة" : "في يده"}</span>
      </span>
    </>
  );
  return (
    <li className="border-t border-line first:border-t-0 flex flex-col">
      {onOpen ? (
        <button type="button" onClick={onOpen} className="cursor-pointer text-start flex items-center gap-3 min-h-14 py-2 -mx-3 px-3 rounded-[12px] transition-colors hover:bg-soft">{inner}</button>
      ) : (
        <div className="flex items-center gap-3 min-h-14 py-2">{inner}</div>
      )}
    </li>
  );
}

export function TransferRow({ t, onOpen, showProject }: { t: CustodyTransfer; onOpen: () => void; showProject?: boolean }) {
  const st = TRANSFER_STATUS[t.status];
  return (
    <li className="border-t border-line first:border-t-0 flex flex-col">
      <button type="button" onClick={onOpen} className="cursor-pointer text-start flex items-center gap-3 min-h-14 py-2 -mx-3 px-3 rounded-[12px] transition-colors hover:bg-soft">
        <span className="flex-1 min-w-0 flex flex-col">
          <span className="text-[15px] font-semibold break-words">{t.sender?.full_name ?? "الخزينة"} ← {t.receiver?.full_name ?? ""}</span>
          <span className="text-[13px] text-muted">{[t.purpose, showProject ? t.project?.name ?? "عهدة المرحلة" : null, formatDate(t.created_at)].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="flex flex-col items-end gap-1 flex-none">
          <span className="text-[15px] font-semibold whitespace-nowrap">{formatSAR(t.amount)}</span>
          <Badge tone={st.tone}>{st.label}</Badge>
        </span>
      </button>
    </li>
  );
}

/** تحويل عهدة: من الخزينة أو من عهدتي، لمستلم يؤكد الاستلام */
export function SendDialog({ sources, recipients, project, projectLabel, pending, error, onClose, onSend }: {
  sources: SendSource[]; recipients: Recipient[]; project: string | null; projectLabel: string;
  pending: boolean; error: string | null; onClose: () => void; onSend: (fd: FormData) => void;
}) {
  const [src, setSrc] = useState(sources[0]?.key ?? "");
  const [purpose, setPurpose] = useState(project ? "مصروفات اللجنة" : "عهدة المرحلة للفصل");
  const [amount, setAmount] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const s = sources.find((x) => x.key === src);
  const over = s?.available !== null && s?.available !== undefined && Number(amount) > s.available;
  return (
    <Modal open onClose={onClose} title="تحويل عهدة" subtitle={projectLabel} icon="wallet" size="lg"
      footer={<>
        <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button type="submit" form="send-form" disabled={pending || over}>{pending ? "جارٍ التحويل…" : "تحويل"}</Button>
      </>}>
      <form id="send-form" className="flex flex-col gap-3.5" onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set("source", s?.source ?? "own");
        fd.set("from_project", s?.fromProject ?? "");
        fd.set("project", project ?? "");
        fd.set("purpose", purpose);
        onSend(fd);
      }}>
        <FormError error={error} />
        {sources.length > 1 && (
          <Group label="من">
            <div className="flex flex-wrap gap-2">
              {sources.map((x) => <Pill key={x.key} on={src === x.key} onClick={() => setSrc(x.key)}>{x.label}</Pill>)}
            </div>
          </Group>
        )}
        {s?.available !== null && s?.available !== undefined && (
          <p className="m-0 text-[14px] text-muted">المتاح في {s.label}: <b className="text-navy">{formatSAR(s.available)}</b></p>
        )}
        <Field label="إلى">
          <Select name="to" required defaultValue="">
            <option value="" disabled>اختر المستلم</option>
            {recipients.map((r) => <option key={r.user_id} value={r.user_id}>{r.full_name} · {r.label}</option>)}
          </Select>
        </Field>
        <Field label="المبلغ (ريال)">
          <Input name="amount" type="number" inputMode="decimal" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </Field>
        {over && <div role="status" className="rounded-[12px] bg-warning-bg text-warning px-3.5 py-3 text-[14px]">المبلغ أكبر من المتاح.</div>}
        <Group label="الغرض">
          <div className="flex flex-wrap gap-2">
            {CUSTODY_PURPOSES.filter((p) => (project ? p !== "عهدة المرحلة للفصل" : p !== "مصروفات اللجنة" && p !== "مشتريات لقاء")).map((p) => (
              <Pill key={p} on={purpose === p} onClick={() => setPurpose(p)}>{p}</Pill>
            ))}
          </div>
        </Group>
        <Field label="إيصال التحويل (اختياري)" hint="صورة التحويل البنكي أو سند الاستلام.">
          <span className={`flex items-center gap-3 rounded-[12px] border border-dashed px-3.5 min-h-14 cursor-pointer ${fileName ? "border-blue bg-blue-tint" : "border-line-strong"}`}>
            <Icon name={fileName ? "check" : "upload"} size={20} className="text-blue flex-none" />
            <span className="flex-1 min-w-0 font-normal text-[14px] break-words">{fileName ?? "اختر ملفاً"}</span>
            <input type="file" name="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)} />
          </span>
        </Field>
        <Field label="ملاحظة (اختياري)">
          <Textarea name="note" maxLength={500} />
        </Field>
        <p className="m-0 text-[13px] text-muted">يصل إشعار للمستلم ليؤكد الاستلام، ولا تدخل العهدة رصيده حتى يؤكد.</p>
      </form>
    </Modal>
  );
}

export function TransferView({ t, me, pending, error, onClose, onAnswer, onCancel }: {
  t: CustodyTransfer; me: string; pending: boolean; error: string | null;
  onClose: () => void; onAnswer: (accept: boolean, note: string) => void; onCancel: () => void;
}) {
  const [note, setNote] = useState("");
  const [reject, setReject] = useState(false);
  const toMe = t.to_id === me && t.status === "pending";
  const mine = t.created_by === me && t.status === "pending";
  const st = TRANSFER_STATUS[t.status];
  const rows: [string, string | null][] = [
    ["من", t.sender?.full_name ?? "الخزينة"],
    ["إلى", t.receiver?.full_name ?? null],
    ["المشروع", t.project?.name ?? "عهدة المرحلة"],
    ["الغرض", t.purpose],
    ["أُرسل", formatDateTime(t.created_at)],
    [t.status === "rejected" ? "رُدّ" : "استُلم", t.answered_at && t.status !== "cancelled" ? formatDateTime(t.answered_at) : null],
  ];
  return (
    <Modal open onClose={onClose} title={formatSAR(t.amount)} subtitle={t.purpose} icon="wallet"
      footer={<>
        {mine && <Button variant="ghost" disabled={pending} onClick={onCancel}>سحب التحويل</Button>}
        <Button variant="ghost" onClick={onClose}>إغلاق</Button>
        {toMe && (reject
          ? <Button disabled={pending || note.trim().length < 3} onClick={() => onAnswer(false, note)}>تأكيد عدم الاستلام</Button>
          : <Button disabled={pending} onClick={() => onAnswer(true, note)}><Icon name="check" size={16} />استلمتها</Button>)}
      </>}>
      <FormError error={error} />
      <span className="self-start"><Badge tone={st.tone}>{st.label}</Badge></span>
      <dl className="m-0 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
        {rows.filter(([, v]) => v).map(([l, v]) => (
          <div key={l} className="flex flex-col min-w-0"><dt className="text-[13px] text-muted">{l}</dt><dd className="m-0 text-[15px] break-words">{v}</dd></div>
        ))}
      </dl>
      {t.note && <div className="rounded-[12px] bg-soft p-3 text-[14px]"><b>ملاحظة المرسل:</b> {t.note}</div>}
      {t.reply_note && <div className="rounded-[12px] bg-danger-bg text-danger p-3 text-[14px]"><b>رد المستلم:</b> {t.reply_note}</div>}
      {t.url && <a href={t.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 min-h-11 text-[15px]"><Icon name="link" size={18} />{t.file_name ?? "الإيصال"}</a>}
      {toMe && (
        <div className="rounded-[12px] border border-line p-3 flex flex-col gap-3">
          <span className="font-semibold text-[14px]">هل استلمت المبلغ؟</span>
          <div className="flex flex-wrap gap-2">
            <Pill on={!reject} onClick={() => setReject(false)}>استلمته</Pill>
            <Pill on={reject} onClick={() => setReject(true)}>لم يصلني</Pill>
          </div>
          {reject && <Field label="ما المشكلة؟"><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>}
        </div>
      )}
    </Modal>
  );
}

/** تسوية عهدة: المحاسب يسجل ما أُعيد، ويُغلق الحساب على صفر */
export function SettleDialog({ a, pending, error, onClose, onSettle }: {
  a: CustodyAccount; pending: boolean; error: string | null; onClose: () => void; onSettle: (returned: string, note: string) => void;
}) {
  const due = Math.max(a.balance, 0);
  const [returned, setReturned] = useState(String(due));
  const [note, setNote] = useState("");
  const diff = Math.round((due - (Number(returned) || 0)) * 100) / 100;
  const blocked = a.pending_in > 0 || a.pending_out > 0;
  return (
    <Modal open onClose={onClose} title={`تسوية عهدة ${a.holder_name}`} subtitle={a.project_name ?? "عهدة المرحلة"} icon="wallet"
      footer={<>
        <Button variant="ghost" onClick={onClose}>إغلاق</Button>
        <Button disabled={pending || blocked || (diff !== 0 && note.trim().length < 3)} onClick={() => onSettle(returned, note)}>تسوية</Button>
      </>}>
      <FormError error={error} />
      <dl className="m-0 grid grid-cols-3 gap-3">
        {([["استلم", a.received - a.sent], ["فواتير معتمدة", a.spent], [a.balance < 0 ? "مستحق له" : "في يده", Math.abs(a.balance)]] as const).map(([l, v]) => (
          <div key={l} className="flex flex-col"><dt className="text-[13px] text-muted">{l}</dt><dd className="m-0 text-[15px] font-semibold">{formatSAR(v)}</dd></div>
        ))}
      </dl>
      {blocked && <div role="status" className="rounded-[12px] bg-warning-bg text-warning px-3.5 py-3 text-[14px]">في العهدة تحويل بانتظار التأكيد. يُستلم أو يُسحب أولاً.</div>}
      {a.balance < 0 ? (
        <p className="m-0 text-[15px] leading-7">صرف من جيبه أكثر من عهدته بـ {formatSAR(-a.balance)}. التسوية تسجل أنه يُصرف له، وتغلق العهدة.</p>
      ) : (
        <Field label="المبلغ المُعاد نقداً (ريال)">
          <Input type="number" inputMode="decimal" min={0} step="0.01" value={returned} onChange={(e) => setReturned(e.target.value)} />
        </Field>
      )}
      {diff !== 0 && a.balance >= 0 && (
        <div role="status" className="rounded-[12px] bg-warning-bg text-warning px-3.5 py-3 text-[14px]">
          {diff > 0 ? `عجز ${formatSAR(diff)} عن الرصيد.` : `زيادة ${formatSAR(-diff)} على الرصيد.`} اكتب السبب.
        </div>
      )}
      <Field label={diff !== 0 && a.balance >= 0 ? "السبب" : "ملاحظة (اختياري)"}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
      <p className="m-0 text-[13px] text-muted">لا تُسوّى عهدة عليها فواتير لم يُبت فيها. وتسوية آخر عهدة في المشروع تكمل متطلب «العهد مسوّاة».</p>
    </Modal>
  );
}

// ---------------------------------------------------------------- المناقلات

export function MoveRow({ m, lines, onOpen }: { m: BudgetMove; lines: LineTotals[]; onOpen: () => void }) {
  const name = (id: string) => lines.find((l) => l.id === id)?.name ?? "";
  const st = MOVE_STATUS[m.status];
  return (
    <li className="border-t border-line first:border-t-0 flex flex-col">
      <button type="button" onClick={onOpen} className="cursor-pointer text-start flex items-center gap-3 min-h-14 py-2 -mx-3 px-3 rounded-[12px] transition-colors hover:bg-soft">
        <span className="flex-1 min-w-0 flex flex-col">
          <span className="text-[15px] font-semibold break-words">{name(m.from_line)} ← {name(m.to_line)}</span>
          <span className="text-[13px] text-muted break-words">{m.reason}</span>
        </span>
        <span className="flex flex-col items-end gap-1 flex-none">
          <span className="text-[15px] font-semibold whitespace-nowrap">{formatSAR(m.amount)}</span>
          <Badge tone={st.tone}>{st.label}</Badge>
        </span>
      </button>
    </li>
  );
}

export function MoveForm({ lines, available, pending, error, onClose, onSend }: {
  lines: LineTotals[]; available: Record<string, number>; pending: boolean; error: string | null;
  onClose: () => void; onSend: (v: { from: string; to: string; amount: string; reason: string }) => void;
}) {
  const [from, setFrom] = useState(lines.filter((l) => (available[l.id] ?? 0) > 0).sort((a, b) => (available[b.id] ?? 0) - (available[a.id] ?? 0))[0]?.id ?? "");
  const [to, setTo] = useState(lines.find((l) => l.remaining < 0)?.id ?? "");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const avail = available[from] ?? 0;
  const fromLine = lines.find((l) => l.id === from);
  return (
    <Modal open onClose={onClose} title="مناقلة بين البنود" subtitle="نقل مبلغ من بند فيه فائض إلى بند يحتاج." icon="coins"
      footer={<>
        <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button disabled={pending || !from || !to || from === to || !(Number(amount) > 0) || Number(amount) > avail || reason.trim().length < 3}
          onClick={() => onSend({ from, to, amount, reason })}>طلب المناقلة</Button>
      </>}>
      <FormError error={error} />
      <Field label="من بند" hint={from ? `المتاح فيه ${formatSAR(avail)}` : undefined}>
        <Select value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="">اختر البند</option>
          {lines.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </Select>
      </Field>
      <Field label="إلى بند">
        <Select value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">اختر البند</option>
          {lines.filter((l) => l.id !== from).map((l) => <option key={l.id} value={l.id}>{l.name}{l.remaining < 0 ? " (متجاوز)" : ""}</option>)}
        </Select>
      </Field>
      <Field label="المبلغ (ريال)">
        <Input type="number" inputMode="decimal" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      {Number(amount) > avail && <div role="status" className="rounded-[12px] bg-warning-bg text-warning px-3.5 py-3 text-[14px]">المبلغ أكبر من المتاح في البند.</div>}
      <Field label="السبب">
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      </Field>
      <p className="m-0 text-[13px] text-muted">
        {fromLine?.name === EMERGENCY_LINE ? "المناقلة من الطوارئ يعتمدها مدير المشاريع." : "يعتمدها قائد المرحلة، ومن الطوارئ مدير المشاريع."}
      </p>
    </Modal>
  );
}

export function MoveView({ m, lines, canDecide, mine, pending, error, onClose, onDecide, onCancel }: {
  m: BudgetMove; lines: LineTotals[]; canDecide: boolean; mine: boolean; pending: boolean; error: string | null;
  onClose: () => void; onDecide: (approve: boolean, note: string) => void; onCancel: () => void;
}) {
  const [approve, setApprove] = useState(true);
  const [note, setNote] = useState("");
  const name = (id: string) => lines.find((l) => l.id === id)?.name ?? "";
  const from = lines.find((l) => l.id === m.from_line);
  const to = lines.find((l) => l.id === m.to_line);
  const deciding = canDecide && m.status === "pending";
  const st = MOVE_STATUS[m.status];
  return (
    <Modal open onClose={onClose} title={`${name(m.from_line)} ← ${name(m.to_line)}`} subtitle={formatSAR(m.amount)} icon="coins"
      footer={<>
        {mine && m.status === "pending" && <Button variant="ghost" disabled={pending} onClick={onCancel}>سحب الطلب</Button>}
        <Button variant="ghost" onClick={onClose}>إغلاق</Button>
        {deciding && <Button disabled={pending || (!approve && note.trim().length < 3)} onClick={() => onDecide(approve, note)}>{approve ? "اعتماد" : "رفض"}</Button>}
      </>}>
      <FormError error={error} />
      <span className="self-start"><Badge tone={st.tone}>{st.label}</Badge></span>
      <div className="rounded-[12px] bg-soft p-3 text-[14px]"><b>السبب:</b> {m.reason}</div>
      <dl className="m-0 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
        {([["طلبها", `${m.requester?.full_name ?? ""} · ${formatDateTime(m.created_at)}`],
          ["المتبقي في «" + name(m.from_line) + "»", from ? formatSAR(from.remaining) : null],
          ["المتبقي في «" + name(m.to_line) + "»", to ? formatSAR(to.remaining) : null]] as [string, string | null][]).filter(([, v]) => v).map(([l, v]) => (
          <div key={l} className="flex flex-col min-w-0"><dt className="text-[13px] text-muted">{l}</dt><dd className="m-0 text-[15px] break-words">{v}</dd></div>
        ))}
      </dl>
      {m.decision_note && <div className={`rounded-[12px] p-3 text-[14px] ${m.status === "rejected" ? "bg-danger-bg text-danger" : "bg-soft"}`}><b>ملاحظة القرار:</b> {m.decision_note}</div>}
      {deciding && (
        <div className="rounded-[12px] border border-line p-3 flex flex-col gap-3">
          <span className="font-semibold text-[14px]">قرارك</span>
          <div className="flex flex-wrap gap-2">
            <Pill on={approve} onClick={() => setApprove(true)}>اعتماد</Pill>
            <Pill on={!approve} onClick={() => setApprove(false)}>رفض</Pill>
          </div>
          <Field label={approve ? "ملاحظة (اختياري)" : "سبب الرفض"}><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
        </div>
      )}
      {!canDecide && m.status === "pending" && (
        <p className="m-0 text-[13px] text-muted">{from?.name === EMERGENCY_LINE ? "يعتمدها مدير المشاريع." : "يعتمدها قائد المرحلة."}</p>
      )}
    </Modal>
  );
}
