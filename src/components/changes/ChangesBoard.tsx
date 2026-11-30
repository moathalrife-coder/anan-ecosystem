"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Modal } from "@/components/ui/Modal";
import { Section, Surface } from "@/components/ui/Section";
import { Field, FormError, Input, Textarea } from "@/components/settings/form";
import { formatDate } from "@/lib/format";
import type { Committee } from "@/lib/team";
import {
  BEFORE_HINT, CHANGE_KINDS, KIND, changeTitle, statusLabel, MANUAL_KINDS, STATUS, affectedLabel,
  type Change, type ChangeKind,
} from "@/lib/changes";
import { cancelChange, decideChange, recordChange } from "@/app/(app)/projects/[id]/changes/actions";

export function ChangesBoard(props: {
  projectId: string;
  changes: Change[];
  canRecord: boolean;
  canDecide: string[];
  editor: boolean;
  userId: string;
  committees: Committee[];
  focus: string | null;
  approvalText: string;
}) {
  const { changes } = props;
  const [f, setF] = useState<ChangeKind | null>(null);
  const [open, setOpen] = useState<string | null>(props.focus);
  const [adding, setAdding] = useState(false);
  const shown = changes.filter((c) => !f || c.kind === f);
  const cur = changes.find((c) => c.id === open) ?? null;
  const pending = changes.filter((c) => c.status === "pending");
  const mine = pending.filter((c) => props.canDecide.includes(c.id));
  const kinds = CHANGE_KINDS.filter((k) => changes.some((c) => c.kind === k.key));

  const kpis: [string, number][] = [
    ["التغييرات", changes.filter((c) => c.status !== "cancelled").length],
    ["بانتظار الاعتماد", pending.length],
    ["تمس الميزانية", changes.filter((c) => c.kind === "budget").length],
  ];

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-3 gap-2">
        {kpis.map(([l, v]) => (
          <div key={l} className="rounded-[12px] p-3 bg-surface shadow-[var(--shadow-card)] flex flex-col gap-0.5">
            <span className="text-[13px] text-muted">{l}</span>
            <span className="font-display font-semibold text-[28px] sm:text-[32px] leading-10">{v}</span>
          </div>
        ))}
      </div>

      {mine.length > 0 && (
        <Section order={0} title="بانتظار قرارك" lead="تغييرات لا تسري حتى تعتمدها.">
          <Surface className="py-1">
            <ul className="m-0 p-0 list-none flex flex-col">
              {mine.map((c) => <Row key={c.id} c={c} onOpen={() => setOpen(c.id)} />)}
            </ul>
          </Surface>
        </Section>
      )}

      <Section order={1} title="سجل التغييرات"
        lead="كل ما تغيّر بعد اعتماد المشروع: ماذا، ولماذا، ومن قرر، ومن تأثر. تغيير تاريخ لقاء أو إضافته أو حذفه بعد إرسال الجدول، وتعديل البطاقة، يحتاجان اعتماداً، والمناقلات المعتمدة تُسجَّل هنا تلقائياً. يُحفظ السجل كاملاً في الأرشيف عند الإغلاق."
        action={props.canRecord ? <Button onClick={() => setAdding(true)}><Icon name="plus" size={18} />تسجيل تغيير</Button> : undefined}>
        {kinds.length > 1 && (
          <div className="flex gap-2 overflow-x-auto [&>button]:flex-none [&>button]:whitespace-nowrap">
            <Pill on={f === null} onClick={() => setF(null)}>الكل {changes.length}</Pill>
            {kinds.map((k) => (
              <Pill key={k.key} on={f === k.key} onClick={() => setF(k.key)}>{k.label} {changes.filter((c) => c.kind === k.key).length}</Pill>
            ))}
          </div>
        )}
        <Surface className="py-1">
          {shown.length === 0 ? (
            <p className="m-0 py-6 text-center text-[15px] text-muted">
              {changes.length ? "لا تغييرات من هذا النوع." : "لا تغييرات بعد. كل تغيير بعد اعتماد المشروع يُسجَّل هنا."}
            </p>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col">
              {shown.map((c) => <Row key={c.id} c={c} onOpen={() => setOpen(c.id)} />)}
            </ul>
          )}
        </Surface>
      </Section>

      {cur && (
        <ViewDialog key={cur.id} c={cur} projectId={props.projectId} onClose={() => setOpen(null)}
          canDecide={props.canDecide.includes(cur.id)} twoStep={props.approvalText.includes("ثم")}
          canCancel={cur.status === "pending" && (cur.requested_by === props.userId || props.editor)} />
      )}
      {adding && <NewDialog projectId={props.projectId} committees={props.committees} onClose={() => setAdding(false)} />}
    </div>
  );
}

function Row({ c, onOpen }: { c: Change; onOpen: () => void }) {
  const k = KIND[c.kind];
  const line = [c.before_text, c.after_text].filter(Boolean).map((x) => x!.split("\n")[0]).join(" ← ");
  return (
    <li className="border-t border-line first:border-t-0">
      <button type="button" onClick={onOpen}
        className="w-full min-h-16 py-3 px-1 flex items-center gap-3 text-start bg-transparent cursor-pointer text-navy rounded-[10px] hover:bg-soft">
        <span className="flex-none w-10 h-10 rounded-full bg-page grid place-items-center"><Icon name={k.icon} size={20} className="text-blue" /></span>
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="text-[15px] font-semibold">{changeTitle(c)}</span>
          {line && <span className="text-[14px] text-navy/80 truncate">{line}</span>}
          <span className="text-[13px] text-muted">{[c.by, formatDate(c.created_at)].filter(Boolean).join(" · ")}</span>
        </span>
        <Badge tone={STATUS[c.status].tone}>{statusLabel(c)}</Badge>
      </button>
    </li>
  );
}

function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[13px] text-muted">{label}</span>
      <div className="text-[15px] whitespace-pre-line break-words">{children}</div>
    </div>
  );
}

function ViewDialog({ c, projectId, onClose, canDecide, canCancel, twoStep }: {
  c: Change; projectId: string; onClose: () => void; canDecide: boolean; canCancel: boolean; twoStep: boolean;
}) {
  const [dec, setDec] = useState<"ok" | "no">("ok");
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const k = KIND[c.kind];
  const appr =
    c.status === "recorded" ? "لا يحتاج" :
    c.status === "pending" ? [c.stager ? `اعتمده قائد المرحلة ${c.stager}${c.stage_at ? ` · ${formatDate(c.stage_at)}` : ""}، ` : "", statusLabel(c)].join("") :
    c.status === "cancelled" ? `سحبه صاحبه${c.decided_at ? ` · ${formatDate(c.decided_at)}` : ""}` :
    [c.stager ? `قائد المرحلة ${c.stager}، ثم` : null, c.status === "approved" ? "اعتمده" : "رفضه", c.decider, c.decided_at ? formatDate(c.decided_at) : null].filter(Boolean).join(" · ");
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => {
    setError(null);
    const r = await fn();
    if (r.ok) onClose(); else setError(r.error ?? "تعذّر الحفظ");
  });

  const footer = (
    <>
      {canCancel && !canDecide && (
        sure
          ? <Button variant="ghost" disabled={pending} onClick={() => run(() => cancelChange(projectId, c.id))}>تأكيد السحب</Button>
          : <Button variant="ghost" onClick={() => setSure(true)}>سحب الطلب</Button>
      )}
      {canDecide ? (
        <Button disabled={pending} onClick={() => run(() => decideChange(projectId, c.id, dec === "ok", note))}>
          {pending ? "جارٍ الحفظ…" : "تنفيذ القرار"}
        </Button>
      ) : <Button variant="ghost" onClick={onClose}>إغلاق</Button>}
    </>
  );

  return (
    <Modal open onClose={onClose} size="lg" title={changeTitle(c)} subtitle={formatDate(c.created_at)} icon={k.icon} footer={footer}>
      <FormError error={error} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="rounded-[12px] p-3 bg-page"><Block label="قبل">{c.before_text || "لم يُكتب"}</Block></div>
        <div className="rounded-[12px] p-3 bg-blue-tint"><Block label="بعد">{c.after_text || "لم يُكتب"}</Block></div>
      </div>
      <Block label="السبب">{c.reason}</Block>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Block label="سجّله">{[c.by ?? "المنظومة", formatDate(c.created_at)].join(" · ")}</Block>
        <Block label="الاعتماد">{appr}</Block>
      </div>
      {c.decision_note && <Block label={c.status === "rejected" ? "سبب الرفض" : "ملاحظة القرار"}>{c.decision_note}</Block>}
      {c.affected.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-muted">من تأثر</span>
          <div className="flex flex-wrap gap-1.5">
            {c.affected.map((a) => <span key={a} className="inline-flex items-center min-h-8 px-3 rounded-full bg-page text-[13px]">{affectedLabel(a)}</span>)}
          </div>
          {c.affected.includes("parents") && <span className="text-[13px] text-muted">أولياء الأمور يُبلَّغون مع ربط واتساب لاحقاً. الآن يبلّغهم قائد المشروع.</span>}
        </div>
      )}
      {c.kind === "card" && c.version && (
        <Link href={`/projects/${projectId}/card?v=${c.version}`} className="inline-flex items-center gap-1 min-h-10 font-semibold self-start">
          البطاقة النسخة {c.version}<Icon name="forward" size={16} />
        </Link>
      )}
      {c.kind === "budget" && (
        <Link href={`/projects/${projectId}/budget`} className="inline-flex items-center gap-1 min-h-10 font-semibold self-start">
          الميزانية والمناقلات<Icon name="forward" size={16} />
        </Link>
      )}
      {canDecide && (
        <div className="flex flex-col gap-3 border-t border-line pt-3">
          <div role="group" aria-label="قرارك" className="flex flex-col gap-1.5">
            <span className="text-[14px] font-semibold">قرارك</span>
            <div className="flex flex-wrap gap-2">
              <Pill on={dec === "ok"} onClick={() => setDec("ok")}>اعتماد</Pill>
              <Pill on={dec === "no"} onClick={() => setDec("no")}>رفض</Pill>
            </div>
          </div>
          <Field label={dec === "no" ? "سبب الرفض" : "ملاحظة (اختيارية)"}
            hint={dec === "ok" ? (c.step === "stage" && twoStep ? "بعد اعتمادك ينتقل لمدير المشاريع، ولا يسري حتى يعتمده." : c.kind === "card" ? "يُطبَّق التعديل على البطاقة وتُحفظ نسخة جديدة، ويصل إشعار لمن يتأثر." : c.payload?.action ? "يُطبَّق على الجدول تلقائياً، ويصل إشعار لمن يتأثر." : "يصل إشعار لمن يتأثر.") : "يصل لمن طلب التغيير."}>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </Field>
        </div>
      )}
    </Modal>
  );
}

function NewDialog({ projectId, committees, onClose }: { projectId: string; committees: Committee[]; onClose: () => void }) {
  const [kind, setKind] = useState<ChangeKind>("date");
  const [title, setTitle] = useState("");
  const [before, setBefore] = useState("");
  const [after, setAfter] = useState("");
  const [reason, setReason] = useState("");
  const [who, setWho] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const hint = BEFORE_HINT[kind] ?? ["قبل", "بعد"];
  const opts = [...committees, "team", "parents"];
  const tog = (x: string) => setWho((w) => (w.includes(x) ? w.filter((y) => y !== x) : [...w, x]));

  return (
    <Modal open onClose={onClose} size="lg" title="تسجيل تغيير" icon="edit"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={pending} onClick={() => start(async () => {
            setError(null);
            const r = await recordChange(projectId, { kind, title, before, after, reason, affected: who });
            if (r.ok) onClose(); else setError(r.error);
          })}>{pending ? "جارٍ الحفظ…" : "تسجيل"}</Button>
        </>
      }>
      <FormError error={error} />
      <div role="group" aria-label="نوع التغيير" className="flex flex-col gap-1.5">
        <span className="text-[14px] font-semibold">نوع التغيير</span>
        <div className="flex flex-wrap gap-2">
          {MANUAL_KINDS.map((k) => <Pill key={k} on={kind === k} onClick={() => setKind(k)}>{KIND[k].label}</Pill>)}
        </div>
        <span className="text-[13px] text-muted">
          المناقلات تُسجَّل تلقائياً من <Link href={`/projects/${projectId}/budget`}>الميزانية</Link>، وتعديل البطاقة يُطلب من <Link href={`/projects/${projectId}/card`}>البطاقة</Link>، وتغيير تاريخ لقاء أو إضافته أو حذفه من <Link href={`/projects/${projectId}/schedule`}>الجدول</Link>.
        </span>
      </div>
      <Field label="ما الذي تغيّر" hint="مثل: اعتذار مشرف الفعاليات، أو تغيير فقرة في البرنامج.">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="قبل"><Input value={before} onChange={(e) => setBefore(e.target.value)} placeholder={hint[0]} maxLength={1000} /></Field>
        <Field label="بعد"><Input value={after} onChange={(e) => setAfter(e.target.value)} placeholder={hint[1]} maxLength={1000} /></Field>
      </div>
      <Field label="السبب">
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      </Field>
      <div role="group" aria-label="من يتأثر" className="flex flex-col gap-1.5">
        <span className="text-[14px] font-semibold">من يتأثر</span>
        <div className="flex flex-wrap gap-2">
          {opts.map((x) => <Pill key={x} on={who.includes(x)} onClick={() => tog(x)}>{affectedLabel(x)}</Pill>)}
        </div>
      </div>
      <p className="m-0 rounded-[12px] bg-page px-3.5 py-3 text-[14px]">
        يُسجَّل مباشرة للتوثيق ويصل إشعار لمن يتأثر.
      </p>
    </Modal>
  );
}
