"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Modal } from "@/components/ui/Modal";
import { Field, FormError, Textarea } from "@/components/settings/form";
import { formatDate } from "@/lib/format";
import { SG_KIND, SG_STATUS, SG_TOPIC, type InboxSuggestion, type MySuggestion, type SgKind, type SgStatus } from "@/lib/suggestions";
import { answerSuggestion } from "@/app/(app)/suggestions/actions";
import { SuggestButton } from "./SuggestButton";

type Props = { reviewer: boolean; mine: MySuggestion[]; inbox: InboxSuggestion[] };
const STATUSES = Object.keys(SG_STATUS) as SgStatus[];

const card = "rounded-[16px] bg-surface shadow-[var(--shadow-card)]";

export function SuggestionsBoard({ reviewer, mine, inbox }: Props) {
  const [tab, setTab] = useState<"inbox" | "mine">(reviewer ? "inbox" : "mine");
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {reviewer ? (
          <div role="tablist" aria-label="الاقتراحات" className="flex flex-wrap gap-1 bg-blue-tint rounded-[12px] p-1">
            {([["inbox", "الواردة", inbox.filter((x) => x.status === "new").length], ["mine", "اقتراحاتي", 0]] as const).map(([k, label, n]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`inline-flex items-center gap-2 min-h-10 px-3.5 rounded-[9px] text-[14px] font-semibold cursor-pointer ${
                  tab === k ? "bg-surface text-navy shadow-[0_1px_2px_rgba(15,26,44,.08)]" : "text-muted"}`}>
                {label}
                {n > 0 && <span className="min-w-6 h-6 px-1.5 rounded-full bg-orange text-navy text-[12px] inline-flex items-center justify-center">{n}</span>}
              </button>
            ))}
          </div>
        ) : <span />}
        <SuggestButton inPage />
      </div>
      {tab === "inbox" ? <Inbox items={inbox} /> : <Mine items={mine} />}
    </div>
  );
}

function Head({ kind, topic, status, date }: { kind: SgKind; topic: string; status: SgStatus; date: string }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 font-semibold text-[14px]">
        <Icon name={SG_KIND[kind].icon} size={18} className="text-blue" />
        {SG_KIND[kind].label}
      </span>
      <span className="text-[13px] text-muted">{topic} · {formatDate(date)}</span>
      <span className="ms-auto"><Badge tone={SG_STATUS[status].tone}>{SG_STATUS[status].label}</Badge></span>
    </span>
  );
}

function Mine({ items }: { items: MySuggestion[] }) {
  if (items.length === 0) {
    return <div className={`${card} p-6 text-center text-[14px] text-muted`}>لم ترسل شيئاً بعد. اضغط «اقترح» في أعلى أي صفحة.</div>;
  }
  return (
    <div className="flex flex-col gap-3">
      {items.map((s) => (
        <article key={s.id} className={`${card} p-4 flex flex-col gap-2`}>
          <Head kind={s.kind} topic={SG_TOPIC[s.topic]} status={s.status} date={s.created_at} />
          <p className="m-0 text-[15px] leading-7 whitespace-pre-line break-words">{s.body}</p>
          {s.anonymous && <span className="text-[13px] text-muted">أُرسل بدون اسمك</span>}
          {s.reply && (
            <div className="rounded-[12px] bg-blue-tint p-3 flex flex-col gap-1">
              <span className="text-[13px] font-semibold text-blue">الرد{s.replied_at ? ` · ${formatDate(s.replied_at)}` : ""}</span>
              <p className="m-0 text-[14px] leading-6 whitespace-pre-line break-words">{s.reply}</p>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

function Inbox({ items }: { items: InboxSuggestion[] }) {
  const [status, setStatus] = useState<SgStatus | null>(null);
  const [kind, setKind] = useState<SgKind | null>(null);
  const [open, setOpen] = useState<InboxSuggestion | null>(null);
  const shown = items.filter((s) => (!status || s.status === status) && (!kind || s.kind === kind));
  if (items.length === 0) {
    return <div className={`${card} p-6 text-center text-[14px] text-muted`}>لا شيء في الصندوق بعد. يصلك إشعار مع كل اقتراح جديد.</div>;
  }
  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Pill on={status === null} onClick={() => setStatus(null)}>كل الحالات</Pill>
          {STATUSES.map((st) => {
            const n = items.filter((s) => s.status === st).length;
            return <Pill key={st} on={status === st} onClick={() => setStatus(st)}>{SG_STATUS[st].label}{n ? ` (${n})` : ""}</Pill>;
          })}
        </div>
        <div className="flex flex-wrap gap-2">
          <Pill on={kind === null} onClick={() => setKind(null)}>كل الأنواع</Pill>
          {(Object.keys(SG_KIND) as SgKind[]).map((k) => <Pill key={k} on={kind === k} onClick={() => setKind(k)}>{SG_KIND[k].label}</Pill>)}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="m-0 text-[14px] text-muted">لا شيء بهذه التصفية.</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {shown.map((s) => (
            <button key={s.id} type="button" onClick={() => setOpen(s)}
              className={`${card} motion-lift p-4 flex flex-col gap-2 text-start cursor-pointer text-navy`}>
              <Head kind={s.kind} topic={SG_TOPIC[s.topic]} status={s.status} date={s.created_at} />
              <span className="text-[15px] leading-7 line-clamp-3 break-words">{s.body}</span>
              <span className="text-[13px] text-muted">{s.author ?? "بدون اسم"}{s.reply ? " · تم الرد" : ""}</span>
            </button>
          ))}
        </div>
      )}
      {open && <AnswerDialog s={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function AnswerDialog({ s, onClose }: { s: InboxSuggestion; onClose: () => void }) {
  const router = useRouter();
  const [status, setStatus] = useState<SgStatus>(s.status === "new" ? "reviewing" : s.status);
  const [reply, setReply] = useState(s.reply ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    setError(null);
    const r = await answerSuggestion(s.id, status, reply);
    if (!r.ok) return setError(r.error);
    router.refresh();
    onClose();
  });
  return (
    <Modal open onClose={onClose} title={SG_KIND[s.kind].label} subtitle={`${SG_TOPIC[s.topic]} · ${s.author ?? "بدون اسم"} · ${formatDate(s.created_at)}`}
      icon={SG_KIND[s.kind].icon}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={pending}>إغلاق</Button>
          <Button onClick={save} disabled={pending}>حفظ وإبلاغ المرسل</Button>
        </>
      }>
      <div className="flex flex-col gap-4">
        <p className="m-0 text-[15px] leading-7 whitespace-pre-line break-words">{s.body}</p>
        <div className="flex flex-col gap-2">
          <span className="text-[14px] font-semibold">الحالة</span>
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((st) => <Pill key={st} on={status === st} onClick={() => setStatus(st)}>{SG_STATUS[st].label}</Pill>)}
          </div>
        </div>
        <Field label="الرد (يصل للمرسل)" hint={s.replier ? `آخر رد من ${s.replier}` : undefined}>
          <Textarea value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} rows={4} placeholder="شكراً لك، ..." />
        </Field>
        <FormError error={error} />
      </div>
    </Modal>
  );
}
