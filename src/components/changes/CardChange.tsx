"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Modal } from "@/components/ui/Modal";
import { Field, FormError, Input, Textarea } from "@/components/settings/form";
import { formatDate } from "@/lib/format";
import { CARD_FIELDS, cardDiff, type CardData, type CardVersion } from "@/lib/changes";
import { requestCardChange } from "@/app/(app)/projects/[id]/changes/actions";

export type CardChangeProps = {
  projectId: string;
  current: CardData;
  versions: CardVersion[];
  pending: { id: string; title: string } | null;
  canRequest: boolean;
  openVersion: number | null;
  approvalText: string;
};

const show = (k: keyof CardData, v: CardData[keyof CardData]) =>
  v === null || v === "" ? "غير محدد" : k === "weekly" ? (v ? "نعم" : "لا") : k === "starts_on" || k === "ends_on" ? formatDate(String(v)) : String(v);

/** شريط النسخة وطلب التعديل فوق البطاقة */
export function CardChangeBar(p: CardChangeProps) {
  const latest = p.versions.at(-1)?.n ?? 1;
  const [dlg, setDlg] = useState<"req" | "ver" | null>(p.openVersion ? "ver" : null);
  const [prefill, setPrefill] = useState<CardData | null>(null);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="success"><Icon name="check" size={14} />معتمدة · النسخة {latest}</Badge>
        {p.versions.length > 1 && (
          <Button variant="ghost" onClick={() => setDlg("ver")}><Icon name="clock" size={18} />النسخ</Button>
        )}
        {p.canRequest && !p.pending && (
          <Button variant="ghost" onClick={() => { setPrefill(null); setDlg("req"); }}><Icon name="edit" size={18} />طلب تعديل</Button>
        )}
      </div>
      {dlg === "req" && <RequestDialog projectId={p.projectId} current={p.current} prefill={prefill} approvalText={p.approvalText} onClose={() => setDlg(null)} />}
      {dlg === "ver" && (
        <VersionsDialog versions={p.versions} focus={p.openVersion} canRestore={p.canRequest && !p.pending}
          onRestore={(d) => { setPrefill(d); setDlg("req"); }} onClose={() => setDlg(null)} />
      )}
    </>
  );
}

export function PendingCardNote({ projectId, pending }: { projectId: string; pending: { id: string; title: string } }) {
  return (
    <p className="m-0 rounded-[12px] bg-warning-bg px-3.5 py-3 text-[14px] flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="flex items-center gap-2"><Icon name="hourglass" size={18} className="text-[#8f5a00]" />{pending.title}، بانتظار الاعتماد. لا تتغير البطاقة حتى يُعتمد.</span>
      <Link href={`/projects/${projectId}/changes?c=${pending.id}`} className="inline-flex items-center gap-1 min-h-10 font-semibold">فتح الطلب<Icon name="forward" size={16} /></Link>
    </p>
  );
}

function RequestDialog({ projectId, current, prefill, approvalText, onClose }: {
  projectId: string; current: CardData; prefill: CardData | null; approvalText: string; onClose: () => void;
}) {
  const [d, setD] = useState<CardData>(prefill ?? current);
  const [reason, setReason] = useState(prefill ? "استرجاع نسخة سابقة من البطاقة" : "");
  const [team, setTeam] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof CardData>(k: K, v: CardData[K]) => setD((x) => ({ ...x, [k]: v }));
  const num = (s: string) => (s.trim() === "" ? null : Math.round(Number(s)));
  const changed = cardDiff(current, d);

  return (
    <Modal open onClose={onClose} size="lg" title="طلب تعديل البطاقة" subtitle="يُطبَّق بعد الاعتماد ويُحفظ نسخة جديدة" icon="edit"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={pending || changed.length === 0} onClick={() => start(async () => {
            setError(null);
            const values = Object.fromEntries(changed.map((k) => [k, d[k]])) as Partial<CardData>;
            const r = await requestCardChange(projectId, values, reason, team ? ["team"] : []);
            if (r.ok) onClose(); else setError(r.error);
          })}>{pending ? "جارٍ الإرسال…" : "إرسال للاعتماد"}</Button>
        </>
      }>
      <FormError error={error} />
      <Field label="اسم المشروع"><Input value={d.name} onChange={(e) => set("name", e.target.value)} maxLength={120} /></Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="البداية"><Input type="date" value={d.starts_on ?? ""} onChange={(e) => set("starts_on", e.target.value || null)} /></Field>
        <Field label="النهاية"><Input type="date" value={d.ends_on ?? ""} onChange={(e) => set("ends_on", e.target.value || null)} /></Field>
        <Field label="عدد اللقاءات"><Input type="number" inputMode="numeric" min={1} max={200} value={d.meetings_count ?? ""} onChange={(e) => set("meetings_count", num(e.target.value))} /></Field>
        <Field label="العدد المستهدف"><Input type="number" inputMode="numeric" min={1} max={5000} value={d.target_count ?? ""} onChange={(e) => set("target_count", num(e.target.value))} /></Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Pill on={d.weekly} onClick={() => set("weekly", !d.weekly)}>تكليفات أسبوعية بين اللقاءات</Pill>
      </div>
      <Field label="الفكرة"><Textarea value={d.idea ?? ""} onChange={(e) => set("idea", e.target.value)} maxLength={2000} /></Field>
      <Field label="الأهداف" hint="هدف في كل سطر."><Textarea value={d.goals ?? ""} onChange={(e) => set("goals", e.target.value)} maxLength={3000} /></Field>
      <Field label="سبب التعديل"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
      <div className="flex flex-wrap gap-2">
        <Pill on={team} onClick={() => setTeam(!team)}>إشعار كل الفريق بعد الاعتماد</Pill>
      </div>
      <p className="m-0 rounded-[12px] bg-page px-3.5 py-3 text-[14px]">
        {changed.length
          ? `سيتغير: ${changed.map((k) => CARD_FIELDS.find((f) => f.key === k)!.label).join("، ")}. ${approvalText}، ثم يُطبَّق ويُسجَّل في سجل التغييرات.`
          : "عدّل ما تريد تغييره، وسيُرسل ما تغيّر فقط."}
      </p>
    </Modal>
  );
}

function VersionsDialog({ versions, focus, canRestore, onRestore, onClose }: {
  versions: CardVersion[]; focus: number | null; canRestore: boolean; onRestore: (d: CardData) => void; onClose: () => void;
}) {
  const latest = versions.at(-1)?.n;
  const [sel, setSel] = useState<number>(focus && versions.some((v) => v.n === focus) ? focus : latest ?? 1);
  const v = versions.find((x) => x.n === sel) ?? versions.at(-1)!;
  const prev = versions.find((x) => x.n === v.n - 1) ?? null;
  const diff = prev ? cardDiff(prev.data, v.data) : [];
  return (
    <Modal open onClose={onClose} size="lg" title="نسخ البطاقة" subtitle="كل تعديل معتمد يُحفظ نسخة" icon="clock"
      footer={
        <>
          {canRestore && v.n !== latest && <Button variant="ghost" onClick={() => onRestore(v.data)}>طلب استرجاع هذه النسخة</Button>}
          <Button variant="ghost" onClick={onClose}>إغلاق</Button>
        </>
      }>
      <div className="flex gap-2 overflow-x-auto [&>button]:flex-none [&>button]:whitespace-nowrap">
        {[...versions].reverse().map((x) => (
          <Pill key={x.n} on={x.n === v.n} onClick={() => setSel(x.n)}>النسخة {x.n}{x.n === latest ? " (الحالية)" : ""}</Pill>
        ))}
      </div>
      <p className="m-0 text-[14px] text-muted">
        {v.n === 1 ? "البطاقة كما اعتُمدت في المقترح." : [`طلبها ${v.by ?? "غير معروف"}`, formatDate(v.created_at)].join(" · ")}
      </p>
      <ul className="m-0 p-0 list-none flex flex-col">
        {CARD_FIELDS.map((f) => {
          const ch = diff.includes(f.key);
          return (
            <li key={f.key} className={`grid grid-cols-[110px_minmax(0,1fr)] sm:grid-cols-[150px_minmax(0,1fr)] gap-3 py-2.5 border-t border-line first:border-t-0 text-[15px] ${ch ? "bg-blue-tint -mx-2 px-2 rounded-[8px]" : ""}`}>
              <span className="text-muted">{f.label}</span>
              <span className="break-words whitespace-pre-line">
                {show(f.key, v.data[f.key])}
                {ch && prev && <span className="block text-[13px] text-muted">كان: {show(f.key, prev.data[f.key])}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
