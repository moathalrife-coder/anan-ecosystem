"use client";

import { arCount } from "@/lib/marketing";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Modal } from "@/components/ui/Modal";
import { Section, Surface } from "@/components/ui/Section";
import { Field, FormError, Textarea } from "@/components/settings/form";
import { formatDate, formatDateTime } from "@/lib/format";
import { BLOCKERS, CLOSURE_STATUS, type CloseState } from "@/lib/closing";
import type { ClosingData } from "@/lib/data/closing";
import { cancelClose, decideClose, reopenProject, requestClose } from "@/app/(app)/projects/[id]/closing/actions";

export type CloseProps = {
  closed: boolean;
  closedAt: string | null;
  phase: number;
  canRequest: boolean;
  canDecide: boolean;
  canReopen: boolean;
};

type Res = { ok: boolean; error?: string };
type Req = ClosingData["requirements"][number];

export function CloseView(props: {
  projectId: string;
  data: ClosingData;
  close: CloseProps;
  pending: boolean;
  run: (fn: () => Promise<Res>, after?: () => void) => void;
}) {
  const { closeState: st, closures, requirements: reqs } = props.data;
  const c = props.close;
  const [dialog, setDialog] = useState<"request" | "decide" | "reopen" | null>(null);
  const pendingReq = closures.find((x) => x.status === "pending") ?? null;
  const lastClose = closures.find((x) => x.kind === "close" && x.status === "approved") ?? null;
  const lastReturn = !pendingReq && !c.closed ? closures.find((x) => x.kind === "close") : null;
  const hard = st ? BLOCKERS.reduce((a, b) => a + (st[b.key] ?? 0), 0) : 0;
  const missing = reqs.filter((r) => !r.done_at && !r.exception_note);

  let head: { icon: "lock" | "clock" | "flag"; tone: string; title: string; text: string };
  if (c.closed) {
    head = {
      icon: "lock", tone: "bg-blue-tint text-blue", title: "المشروع مغلق",
      text: `أُغلق ${c.closedAt ? formatDate(c.closedAt) : ""}${lastClose?.decider ? ` باعتماد ${lastClose.decider}` : ""}. كل صفحاته للقراءة فقط${
        c.canReopen ? "، ويعيد فتحه مدير المشاريع لطارئ بسبب مكتوب." : "."}`,
    };
  } else if (pendingReq) {
    head = {
      icon: "clock", tone: "bg-warning-bg text-[#8f5a00]", title: "طلب الإغلاق بانتظار قائد المرحلة",
      text: `رفعه ${pendingReq.requester ?? "قائد المشروع"} ${formatDateTime(pendingReq.created_at)}${
        pendingReq.exceptions.length ? ` · ${pendingReq.exceptions.length} استثناء` : ""}.`,
    };
  } else {
    head = {
      icon: "flag", tone: "bg-blue-tint text-blue", title: "إغلاق المشروع",
      text: c.phase < 6
        ? "يبدأ الإغلاق في المرحلة 6 (الإغلاق والتقييم)."
        : hard > 0
          ? "سوِّ ما في القائمة تحت أولاً، ثم ارفع طلب الإغلاق لقائد المرحلة."
          : "يرفع قائد المشروع طلب الإغلاق، ويعتمده قائد المرحلة. بعدها يصير المشروع للقراءة فقط.",
    };
  }

  return (
    <>
      <div className="rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-wrap items-center gap-3">
        <span className={`w-10 h-10 rounded-[12px] inline-flex items-center justify-center flex-none ${head.tone}`}>
          <Icon name={head.icon} size={22} />
        </span>
        <div className="flex-1 min-w-[200px] flex flex-col gap-0.5">
          <span className="font-semibold text-[16px]">{head.title}</span>
          <span className="text-[13px] text-muted">{head.text}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {pendingReq && c.canRequest && !c.canDecide && (
            <Button variant="ghost" disabled={props.pending} onClick={() => props.run(() => cancelClose(props.projectId))}>
              <Icon name="close" size={16} />
              سحب الطلب
            </Button>
          )}
          {pendingReq && c.canDecide && (
            <Button onClick={() => setDialog("decide")}>
              <Icon name="check" size={18} />
              قرار الإغلاق
            </Button>
          )}
          {!pendingReq && !c.closed && c.canRequest && hard === 0 && (
            <Button onClick={() => setDialog("request")}>
              <Icon name="send" size={18} />
              طلب إغلاق المشروع
            </Button>
          )}
          {c.closed && c.canReopen && (
            <Button variant="ghost" onClick={() => setDialog("reopen")}>
              <Icon name="edit" size={16} />
              إعادة فتح المشروع
            </Button>
          )}
        </div>
      </div>
      {lastReturn?.status === "returned" && lastReturn.decision_note && (
        <div className="rounded-[12px] bg-danger-bg text-danger p-3 text-[14px] flex gap-2">
          <Icon name="warning" size={18} className="flex-none mt-0.5" />
          أُعيد طلب الإغلاق: {lastReturn.decision_note}
        </div>
      )}

      {!c.closed && st && (
        <Section order={0} title="ما يمنع الإغلاق" lead="المال والطلبات المعلّقة تُسوّى قبل الإغلاق، وليس لها استثناء.">
          <Surface className="py-1">
            <ul className="m-0 p-0 list-none flex flex-col">
              {BLOCKERS.map((b) => {
                const n = st[b.key] ?? 0;
                return (
                  <li key={b.key} className="border-t border-line first:border-t-0 py-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Icon name={n ? "warning" : "success"} size={18} className={n ? "text-danger" : "text-success"} />
                    <span className="flex-1 min-w-[180px] text-[15px]">{b.label}</span>
                    {n ? (
                      <Link href={`/projects/${props.projectId}/${b.tab}`} className="text-[14px] font-semibold text-blue min-h-10 inline-flex items-center gap-1">
                        {n} · {b.fix}
                        <Icon name="forward" size={14} />
                      </Link>
                    ) : (
                      <span className="text-[14px] text-muted">لا شيء</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Surface>
        </Section>
      )}

      <Section order={c.closed ? 0 : 1} title="متطلبات المرحلة 6"
        lead={c.closed ? "كما كانت عند الإغلاق." : "المتطلب الناقص يُكمل، أو يُطلب له استثناء بسبب مع طلب الإغلاق."}>
        <Surface className="py-1">
          {reqs.length === 0 ? (
            <p className="m-0 py-4 text-[14px] text-muted">لا متطلبات لهذه المرحلة.</p>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col">
              {reqs.map((r) => <ReqLine key={r.id} r={r} />)}
            </ul>
          )}
        </Surface>
      </Section>

      {!c.closed && st && <OnClose st={st} />}

      {closures.length > 0 && (
        <details className="rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4">
          <summary className="cursor-pointer font-semibold text-[15px] min-h-6">سجل الإغلاق ({closures.length})</summary>
          <ul className="m-0 mt-3 p-0 list-none flex flex-col">
            {closures.map((x) => (
              <li key={x.id} className="border-t border-line first:border-t-0 py-3 flex flex-col gap-1 text-[14px]">
                <span className="flex flex-wrap items-center gap-2">
                  <b>{x.kind === "reopen" ? "إعادة فتح" : "طلب إغلاق"}</b>
                  {x.kind === "close" && <Badge tone={CLOSURE_STATUS[x.status].tone}>{CLOSURE_STATUS[x.status].label}</Badge>}
                  <span className="text-muted text-[13px]">{x.requester ?? "—"} · {formatDateTime(x.created_at)}</span>
                </span>
                {x.note && <span>{x.kind === "reopen" ? "السبب: " : ""}{x.note}</span>}
                {x.exceptions.map((e) => (
                  <span key={e.requirement_id} className="text-[13px] text-muted">استثناء «{e.title}»: {e.reason}</span>
                ))}
                {x.kind === "close" && x.decided_at && x.status !== "cancelled" && (
                  <span className="text-[13px] text-muted">
                    {x.status === "approved" ? "اعتمده" : "أعاده"} {x.decider ?? "—"} {formatDateTime(x.decided_at)}
                    {x.decision_note ? ` · ${x.decision_note}` : ""}
                    {x.status === "approved" && x.tasks_closed ? ` · أُقفلت ${arCount(x.tasks_closed, ["مهمة مفتوحة واحدة", "مهمتان مفتوحتان", "مهام مفتوحة", "مهمة مفتوحة"])}` : ""}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {dialog === "request" && <RequestDialog projectId={props.projectId} missing={missing} st={st} onClose={() => setDialog(null)} />}
      {dialog === "decide" && pendingReq && (
        <DecideCloseDialog projectId={props.projectId} req={pendingReq} st={st} onClose={() => setDialog(null)} />
      )}
      {dialog === "reopen" && <ReopenDialog projectId={props.projectId} onClose={() => setDialog(null)} />}
    </>
  );
}

function ReqLine({ r }: { r: Req }) {
  const state = r.done_at ? "done" : r.exception_note ? "ex" : "missing";
  return (
    <li className="border-t border-line first:border-t-0 py-3 flex flex-wrap items-center gap-x-3 gap-y-1">
      <Icon name={state === "missing" ? "clock" : "success"} size={18} className={state === "missing" ? "text-muted" : "text-success"} />
      <span className="flex-1 min-w-[180px] flex flex-col">
        <span className="text-[15px]">{r.title}</span>
        <span className="text-[13px] text-muted">
          {r.owner_label}
          {state === "ex" && ` · استثناء: ${r.exception_note}`}
          {state === "missing" && r.auto_event === "custody.settled" && " · يكتمل عند طلب الإغلاق إن لم تبقَ عهدة"}
        </span>
      </span>
      <Badge tone={state === "done" ? "success" : state === "ex" ? "info" : "neutral"}>
        {state === "done" ? "مكتمل" : state === "ex" ? "باستثناء" : "ناقص"}
      </Badge>
    </li>
  );
}

function OnClose({ st }: { st: CloseState }) {
  const lines: string[] = [
    "كل صفحات المشروع تصير للقراءة فقط: الفريق، والجدول، والمهام، والمالية، والمشاركون، والإعلام، والمستندات.",
    st.tasks ? `تُقفل ${arCount(st.tasks, ["مهمة مفتوحة واحدة", "مهمتان مفتوحتان", "مهام مفتوحة", "مهمة مفتوحة"])} تلقائياً، وتبقى في السجل.` : "لا مهام مفتوحة.",
    ...(st.feedback ? ["يُغلق رابط رأي المشاركين وأولياء الأمور."] : []),
    ...(st.needs ? [`${st.needs} احتياجات لم تُسلَّم تبقى كما هي في السجل.`] : []),
  ];
  return (
    <Section order={2} title="عند الإغلاق" lead="هذا ما يحدث حين يعتمد قائد المرحلة الطلب.">
      <Surface className="py-3">
        <ul className="m-0 ps-5 flex flex-col gap-1.5 text-[14px]">
          {lines.map((l) => <li key={l}>{l}</li>)}
        </ul>
      </Surface>
    </Section>
  );
}

function RequestDialog({ projectId, missing, st, onClose }: { projectId: string; missing: Req[]; st: CloseState | null; onClose: () => void }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // «العهد مسوّاة» يكتمل تلقائياً عند الطلب ما دامت لا عهدة مفتوحة
  const need = missing.filter((r) => r.auto_event !== "custody.settled");
  const ready = need.every((r) => (reasons[r.id] ?? "").trim().length >= 3);
  return (
    <Modal open onClose={onClose} size="lg" title="طلب إغلاق المشروع" subtitle="يصل لقائد المرحلة ليعتمده" icon="flag"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={pending || !ready} onClick={() => start(async () => {
            setError(null);
            const r = await requestClose(projectId, note, need.map((x) => ({ requirement_id: x.id, reason: reasons[x.id] ?? "" })));
            if (!r.ok) return setError(r.error);
            onClose();
            router.refresh();
          })}>{pending ? "جارٍ الإرسال…" : "إرسال الطلب"}</Button>
        </>
      }>
      <FormError error={error} />
      {need.length > 0 && (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-[14px]">هذه المتطلبات لم تكتمل. اكتب سبب الاستثناء لكل واحد:</p>
          {need.map((r) => (
            <Field key={r.id} label={r.title}>
              <Textarea value={reasons[r.id] ?? ""} rows={2} maxLength={300}
                onChange={(e) => setReasons((x) => ({ ...x, [r.id]: e.target.value }))} />
            </Field>
          ))}
        </div>
      )}
      {st && st.tasks > 0 && (
        <p className="m-0 text-[14px] rounded-[12px] bg-blue-tint p-3">عند الاعتماد تُقفل {arCount(st.tasks, ["مهمة مفتوحة واحدة", "مهمتان مفتوحتان", "مهام مفتوحة", "مهمة مفتوحة"])} تلقائياً.</p>
      )}
      <Field label="ملاحظة لقائد المرحلة (اختياري)">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} />
      </Field>
    </Modal>
  );
}

function DecideCloseDialog({ projectId, req, st, onClose }: {
  projectId: string; req: ClosingData["closures"][number]; st: CloseState | null; onClose: () => void;
}) {
  const router = useRouter();
  const [ok, setOk] = useState(true);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal open onClose={onClose} title="قرار إغلاق المشروع" icon="flag"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={pending || (!ok && note.trim().length < 3)} onClick={() => start(async () => {
            setError(null);
            const r = await decideClose(projectId, ok, note);
            if (!r.ok) return setError(r.error);
            onClose();
            router.refresh();
          })}>تنفيذ القرار</Button>
        </>
      }>
      <FormError error={error} />
      {req.note && <p className="m-0 text-[14px]">ملاحظة قائد المشروع: {req.note}</p>}
      {req.exceptions.length > 0 && (
        <ul className="m-0 ps-5 flex flex-col gap-1 text-[14px]">
          {req.exceptions.map((e) => <li key={e.requirement_id}>استثناء «{e.title}»: {e.reason}</li>)}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Pill on={ok} onClick={() => setOk(true)}>اعتماد الإغلاق</Pill>
        <Pill on={!ok} onClick={() => setOk(false)}>إعادة بملاحظات</Pill>
      </div>
      <Field label={ok ? "ملاحظة (اختياري)" : "الملاحظات"}
        hint={ok ? `يصير المشروع للقراءة فقط${st?.tasks ? `، وتُقفل ${arCount(st.tasks, ["مهمة مفتوحة واحدة", "مهمتان مفتوحتان", "مهام مفتوحة", "مهمة مفتوحة"])}` : ""}.` : "تصل لقائد المشروع ليكمل ويعيد الطلب."}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} />
      </Field>
    </Modal>
  );
}

function ReopenDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal open onClose={onClose} title="إعادة فتح المشروع" subtitle="لطارئ فقط، ويُحفظ السبب في السجل" icon="edit"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={pending || reason.trim().length < 3} onClick={() => start(async () => {
            setError(null);
            const r = await reopenProject(projectId, reason);
            if (!r.ok) return setError(r.error);
            onClose();
            router.refresh();
          })}>{pending ? "جارٍ التنفيذ…" : "إعادة الفتح"}</Button>
        </>
      }>
      <FormError error={error} />
      <p className="m-0 text-[14px]">يعود المشروع للمرحلة 6 ويصير قابلاً للتعديل، ثم يُطلب إغلاقه من جديد.</p>
      <Field label="سبب إعادة الفتح">
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={1000} />
      </Field>
    </Modal>
  );
}
