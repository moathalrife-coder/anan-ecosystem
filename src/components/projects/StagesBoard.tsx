"use client";

import { PhaseDot } from "@/components/ui/PhaseTrack";
import { stageLarge } from "@/lib/stage";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Input, Textarea } from "@/components/settings/form";
import { PHASE_NAMES } from "@/lib/roles";
import { formatDateTime } from "@/lib/format";
import type { Requirement, Transition } from "@/lib/data/projects";
import {
  addProjectRequirement,
  confirmRequirement,
  decideAdvance,
  deleteProjectRequirement,
  requestAdvance,
  unconfirmRequirement,
} from "@/app/(app)/projects/[id]/actions";

type Props = {
  projectId: string;
  currentPhase: number;
  requirements: Requirement[];
  transitions: Transition[];
  canEdit: boolean;
  canDecide: boolean;
  isPM: boolean;
  initialPhase?: number;
};

const reqState = (r: Requirement) => (r.done_at ? "done" : r.exception_note ? "exception" : "missing");

export function phaseStats(reqs: Requirement[], phase: number) {
  const list = reqs.filter((r) => r.phase === phase);
  const ready = list.filter((r) => r.done_at || r.exception_note).length;
  return { list, ready, missing: list.length - ready, pct: list.length ? Math.round((ready / list.length) * 100) : 100 };
}

export function StagesBoard(p: Props) {
  const router = useRouter();
  const [phase, setPhase] = useState(p.initialPhase ?? p.currentPhase);
  const [proving, setProving] = useState<Requirement | null>(null);
  const [adding, setAdding] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const pendingTr = p.transitions.find((t) => t.status === "pending") ?? null;
  const st = phaseStats(p.requirements, phase);
  const isCurrent = phase === p.currentPhase;
  const canAdvance = p.canEdit && isCurrent && !pendingTr && p.currentPhase < 6;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      after?.();
      router.refresh();
    });

  return (
    <>
      {/* شريط المراحل */}
      <Card label="المراحل" className="grid! gap-2 grid-cols-2 sm:grid-cols-3 tabs:grid-cols-6">
        {PHASE_NAMES.map((name, i) => {
          const n = i + 1;
          const done = n < p.currentPhase;
          const cur = n === p.currentPhase;
          const sel = n === phase;
          return (
            <button
              key={name}
              type="button"
              aria-pressed={sel}
              onClick={() => setPhase(n)}
              className={`min-w-0 text-start flex flex-col gap-1.5 p-2.5 rounded-[12px] border cursor-pointer ${
                sel ? "border-blue bg-blue-tint" : "border-transparent hover:bg-page"
              }`}
            >
              {/* الخط الزمني: المرحلة الحالية نقطة عنان البرتقالية */}
              <span className="flex items-center gap-1.5 h-4">
                <PhaseDot state={done ? "done" : cur ? "current" : "next"} />
                <span className={`flex-1 h-[3px] rounded-full ${done ? "bg-primary-soft" : "bg-surface-2"}`} />
              </span>
              <span className="flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[12px] font-semibold flex-none ${
                    done ? "bg-surface-2 text-primary" : cur ? "bg-accent text-on-accent" : "bg-surface-2 text-muted"
                  }`}
                >
                  {done ? <Icon name="check" size={14} /> : n}
                </span>
                <span className="text-[14px] font-semibold leading-5">{name}</span>
              </span>
              <span className="text-[12.5px] text-muted">{done ? "مكتملة" : cur ? "المرحلة الحالية" : "لم تبدأ"}</span>
            </button>
          );
        })}
      </Card>

      {pendingTr && (
        <div className="rounded-[24px] bg-warning-bg text-warning p-4 flex flex-wrap items-center gap-3">
          <Icon name="clock" size={24} />
          <div className="flex-1 min-w-[200px] flex flex-col">
            <span className="font-semibold text-[15px]">
              طلب الانتقال إلى «{PHASE_NAMES[pendingTr.to_phase - 1]}» بانتظار قائد المرحلة
            </span>
            <span className="text-[13px]">
              رفعه {pendingTr.requested_by_name ?? "قائد المشروع"} · {formatDateTime(pendingTr.created_at)}
              {pendingTr.exceptions.length > 0 && ` · ${pendingTr.exceptions.length} استثناء`}
            </span>
          </div>
          {p.canDecide && (
            <Button onClick={() => setReviewing(true)}>
              <Icon name="view" size={18} />
              مراجعة الطلب
            </Button>
          )}
        </div>
      )}

      <FormError error={error} />

      <div className="flex flex-col tabs:flex-row gap-4 items-start">
        <Card className="flex-1 min-w-0 w-full">
          <div className="flex flex-wrap justify-between items-start gap-3">
            <div className="flex flex-col gap-1 min-w-0">
              <CardTitle>
                <Icon name="checklist" size={24} className="text-blue" />
                {PHASE_NAMES[phase - 1]}
              </CardTitle>
              <Caption>
                {phase < p.currentPhase
                  ? "مرحلة مكتملة. المتطلبات أدناه كما أُغلقت."
                  : isCurrent
                    ? "المرحلة الحالية. أكمل المتطلبات ثم اطلب الانتقال."
                    : "لم تبدأ بعد. هذه متطلباتها حين تصل إليها."}
              </Caption>
            </div>
            <div className="flex flex-wrap gap-2">
              {p.isPM && phase >= p.currentPhase && (
                <Button variant="ghost" onClick={() => setAdding(true)}>
                  <Icon name="plus" size={18} />
                  متطلب لهذا المشروع
                </Button>
              )}
              {canAdvance && (
                <Button onClick={() => setAdvancing(true)}>
                  <Icon name="forward" size={18} />
                  طلب الانتقال للمرحلة التالية
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Stat label="جاهز" value={st.ready} tone="text-success" />
            <Stat label="ناقص" value={st.missing} tone={st.missing ? "text-danger" : "text-muted"} />
            <Stat label="الجاهزية" value={`${st.pct}٪`} tone="text-navy" />
          </div>
          <div className="h-2 rounded-full bg-surface-2 overflow-hidden" aria-hidden>
            <div className="h-full bg-success rounded-full" style={{ width: `${st.pct}%` }} />
          </div>

          {st.list.length === 0 ? (
            <Caption>لا متطلبات لهذه المرحلة. يضيفها مدير المشاريع من الإعدادات أو لهذا المشروع.</Caption>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col">
              {st.list.map((r) => (
                <ReqRow
                  key={r.id}
                  r={r}
                  canProve={p.canEdit && r.mode === "manual" && phase <= p.currentPhase && !(pendingTr && phase === p.currentPhase)}
                  canDelete={p.isPM && !r.done_at}
                  pending={pending}
                  onProve={() => setProving(r)}
                  onUndo={() => run(() => unconfirmRequirement(p.projectId, r.id))}
                  onDelete={() => run(() => deleteProjectRequirement(p.projectId, r.id))}
                />
              ))}
            </ul>
          )}
          <Caption>
            المتطلب التلقائي يكتمل من المنظومة نفسها (مثل اعتماد المقترح أو الفريق) ولا يعدّله أحد يدوياً. المتطلب اليدوي يُثبت
            بإرفاق ملف أو ملاحظة.
          </Caption>
        </Card>

        <aside className="w-full tabs:w-[340px] flex-none flex flex-col gap-4">
          <Card>
            <CardTitle className="text-[16px]!">
              <Icon name="clock" size={22} className="text-blue" />
              سجل الانتقالات
            </CardTitle>
            {p.transitions.length === 0 ? (
              <Caption>لا انتقالات بعد.</Caption>
            ) : (
              <ol className="m-0 p-0 list-none flex flex-col">
                {p.transitions.map((t) => (
                  <li key={t.id} className="flex flex-col gap-0.5 py-2.5 border-t border-line first:border-t-0">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[14px]">
                        {PHASE_NAMES[t.from_phase - 1]} ← {PHASE_NAMES[t.to_phase - 1]}
                      </span>
                      <Badge tone={t.status === "approved" ? "success" : t.status === "pending" ? "warning" : "danger"}>
                        {t.status === "approved" ? "اعتُمد" : t.status === "pending" ? "بانتظار القرار" : "أُعيد"}
                      </Badge>
                    </span>
                    <span className="text-[13px] text-muted">
                      {t.requested_by_name ? `طلبه ${t.requested_by_name}` : "تلقائي بالتعميد"} · {formatDateTime(t.created_at)}
                    </span>
                    {t.decided_by_name && t.status !== "pending" && (
                      <span className="text-[13px] text-muted">
                        {t.status === "approved" ? "اعتمده" : "أعاده"} {t.decided_by_name}
                        {t.decided_at && ` · ${formatDateTime(t.decided_at)}`}
                      </span>
                    )}
                    {t.exceptions.length > 0 && (
                      <span className="text-[13px] text-warning">استثناءات: {t.exceptions.map((e) => e.title).join("، ")}</span>
                    )}
                    {t.decision_note && <span className="text-[13px] whitespace-pre-line">ملاحظة القرار: {t.decision_note}</span>}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </aside>
      </div>

      {proving && (
        <ProveDialog
          projectId={p.projectId}
          req={proving}
          onClose={() => setProving(null)}
          onDone={() => {
            setProving(null);
            router.refresh();
          }}
        />
      )}
      {adding && (
        <AddReqDialog
          projectId={p.projectId}
          phase={phase}
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            router.refresh();
          }}
        />
      )}
      {advancing && (
        <AdvanceDialog
          projectId={p.projectId}
          currentPhase={p.currentPhase}
          missing={phaseStats(p.requirements, p.currentPhase).list.filter((r) => reqState(r) === "missing")}
          onClose={() => setAdvancing(false)}
          onDone={() => {
            setAdvancing(false);
            router.refresh();
          }}
        />
      )}
      {reviewing && pendingTr && (
        <ReviewDialog
          projectId={p.projectId}
          tr={pendingTr}
          onClose={() => setReviewing(false)}
          onDone={() => {
            setReviewing(false);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone: string }) {
  return (
    <div className="rounded-[12px] bg-page px-3 py-2.5 flex flex-col">
      <span className="text-[13px] text-muted">{label}</span>
      <span className={`font-display text-[22px] font-bold ${tone}`}>{value}</span>
    </div>
  );
}

function ReqRow({
  r,
  canProve,
  canDelete,
  pending,
  onProve,
  onUndo,
  onDelete,
}: {
  r: Requirement;
  canProve: boolean;
  canDelete: boolean;
  pending: boolean;
  onProve: () => void;
  onUndo: () => void;
  onDelete: () => void;
}) {
  const s = reqState(r);
  // أكملته المنظومة لأن لجنته موقوفة في هذا المشروع
  const na = !!r.done_at && !r.done_by_name && !!r.proof_note?.startsWith("لا ينطبق");
  const [confirmDel, setConfirmDel] = useState(false);
  return (
    <li className="flex gap-3 py-3 border-t border-line first:border-t-0">
      <span
        className={`w-8 h-8 rounded-full inline-flex items-center justify-center flex-none ${
          s === "done" ? "bg-success-bg text-success" : s === "exception" ? "bg-warning-bg text-warning" : "bg-page text-muted"
        }`}
      >
        <Icon name={s === "done" ? "check" : s === "exception" ? "warning" : "clock"} size={18} />
      </span>
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[15px]">{r.title}</span>
          <Badge tone={r.mode === "auto" ? "info" : "neutral"}>{r.mode === "auto" ? "تلقائي" : "يدوي"}</Badge>
          {!r.done_at && r.exception_note && <Badge tone="warning">استثناء</Badge>}
          {na && <Badge tone="neutral">لا ينطبق</Badge>}
        </div>
        <span className="text-[13px] text-muted">
          المسؤول: {r.owner_label}
          {r.description ? ` · ${r.description}` : ""}
        </span>
        {r.done_at && !na && (
          <span className="text-[13px] text-success">
            اكتمل {formatDateTime(r.done_at)}
            {r.done_by_name ? ` · ${r.done_by_name}` : ""}
          </span>
        )}
        {r.proof_note && <span className="text-[13px] whitespace-pre-line">{r.proof_note}</span>}
        {r.proof_url && (
          <a href={r.proof_url} target="_blank" rel="noreferrer" className="text-[13px] inline-flex items-center gap-1 w-fit">
            <Icon name="link" size={16} />
            المرفق
          </a>
        )}
        {!r.done_at && r.exception_note && <span className="text-[13px] text-warning">سبب الاستثناء: {r.exception_note}</span>}
        {(canProve || canDelete) && (
          <div className="flex flex-wrap gap-2 pt-1">
            {canProve && !r.done_at && (
              <Button variant="ghost" disabled={pending} onClick={onProve}>
                <Icon name="success" size={18} />
                إثبات المتطلب
              </Button>
            )}
            {canProve && r.done_at && !na && (
              <Button variant="ghost" disabled={pending} onClick={onUndo}>
                <Icon name="back" size={18} />
                تراجع عن التأكيد
              </Button>
            )}
            {canDelete &&
              (confirmDel ? (
                <>
                  <Button className="bg-danger! hover:bg-danger!" disabled={pending} onClick={onDelete}>
                    <Icon name="trash" size={18} />
                    تأكيد الحذف
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmDel(false)}>
                    إلغاء
                  </Button>
                </>
              ) : (
                <Button variant="link" className="text-muted! hover:text-danger! text-[13px]!" disabled={pending} onClick={() => setConfirmDel(true)}>
                  <Icon name="trash" size={16} />
                  حذف من هذا المشروع
                </Button>
              ))}
          </div>
        )}
      </div>
    </li>
  );
}

function useAction(onDone: () => void) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      onDone();
    });
  return { pending, error, go };
}

function ProveDialog({ projectId, req, onClose, onDone }: { projectId: string; req: Requirement; onClose: () => void; onDone: () => void }) {
  const { pending, error, go } = useAction(onDone);
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const ok = !!file || note.trim().length >= 3;
  return (
    <Modal
      open
      onClose={onClose}
      icon="success"
      title="إثبات المتطلب"
      subtitle={req.title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button
            disabled={pending || !ok}
            onClick={() =>
              go(async () => {
                const fd = new FormData();
                fd.set("project", projectId);
                fd.set("req", req.id);
                fd.set("note", note);
                if (file) fd.set("file", file);
                const err = await stageLarge(fd, `projects/${projectId}/requirements/${req.id}`);
                if (err) return { ok: false, error: err };
                return confirmRequirement(fd);
              })
            }
          >
            <Icon name="check" size={18} />
            {pending ? "جارٍ الحفظ…" : "تأكيد المتطلب"}
          </Button>
        </>
      }
    >
      <FormError error={error} />
      <Field label="المرفق" hint="ملف حتى 10 ميغابايت: صورة أو مستند يثبت المتطلب.">
        <input
          type="file"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="block w-full text-[14px] file:me-3 file:min-h-10 file:px-4 file:rounded-[12px] file:border file:border-line-strong file:bg-surface file:font-semibold file:text-navy file:cursor-pointer"
        />
      </Field>
      <Field label="ملاحظة" hint="مطلوبة إن لم ترفق ملفاً.">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  );
}

function AddReqDialog({ projectId, phase, onClose, onDone }: { projectId: string; phase: number; onClose: () => void; onDone: () => void }) {
  const { pending, error, go } = useAction(onDone);
  const [title, setTitle] = useState("");
  const [owner, setOwner] = useState("قائد المشروع");
  const [desc, setDesc] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      icon="plus"
      title="متطلب لهذا المشروع"
      subtitle={`مرحلة «${PHASE_NAMES[phase - 1]}». لتعديل القالب لكل المشاريع استخدم الإعدادات.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button
            disabled={pending || title.trim().length < 3}
            onClick={() => go(() => addProjectRequirement({ project: projectId, phase, title, owner_label: owner, description: desc }))}
          >
            <Icon name="plus" size={18} />
            {pending ? "جارٍ الإضافة…" : "إضافة"}
          </Button>
        </>
      }
    >
      <FormError error={error} />
      <Field label="المتطلب">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="المسؤول عنه">
        <Input value={owner} onChange={(e) => setOwner(e.target.value)} />
      </Field>
      <Field label="وصف (اختياري)">
        <Textarea value={desc} onChange={(e) => setDesc(e.target.value)} />
      </Field>
      <Caption>المتطلب المضاف هنا يدوي، ويُثبت بإرفاق.</Caption>
    </Modal>
  );
}

function AdvanceDialog({
  projectId,
  currentPhase,
  missing,
  onClose,
  onDone,
}: {
  projectId: string;
  currentPhase: number;
  missing: Requirement[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { pending, error, go } = useAction(onDone);
  const [note, setNote] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const allOk = useMemo(() => missing.every((r) => (reasons[r.id] ?? "").trim().length >= 3), [missing, reasons]);
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      icon="forward"
      title="طلب الانتقال للمرحلة التالية"
      subtitle={`من «${PHASE_NAMES[currentPhase - 1]}» إلى «${PHASE_NAMES[currentPhase]}»`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button
            disabled={pending || !allOk}
            onClick={() =>
              go(() =>
                requestAdvance({
                  project: projectId,
                  note,
                  exceptions: missing.map((r) => ({ requirement_id: r.id, reason: reasons[r.id] ?? "" })),
                }),
              )
            }
          >
            <Icon name="send" size={18} />
            {pending ? "جارٍ الإرسال…" : "إرسال لقائد المرحلة"}
          </Button>
        </>
      }
    >
      <FormError error={error} />
      {missing.length === 0 ? (
        <div className="rounded-[12px] bg-success-bg text-success px-3.5 py-3 text-[14px] flex items-center gap-2">
          <Icon name="success" size={20} />
          كل متطلبات المرحلة مكتملة.
        </div>
      ) : (
        <>
          <Caption>
            {missing.length === 1 ? "متطلب واحد ناقص" : `${missing.length} متطلبات ناقصة`}. اكتب سبب الاستثناء لكل منها، ويقرر قائد المرحلة.
          </Caption>
          {missing.map((r) => (
            <Field key={r.id} label={`استثناء: ${r.title}`}>
              <Textarea
                value={reasons[r.id] ?? ""}
                placeholder="السبب"
                onChange={(e) => setReasons((x) => ({ ...x, [r.id]: e.target.value }))}
              />
            </Field>
          ))}
        </>
      )}
      <Field label="رسالة لقائد المرحلة (اختياري)">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  );
}

function ReviewDialog({ projectId, tr, onClose, onDone }: { projectId: string; tr: Transition; onClose: () => void; onDone: () => void }) {
  const { pending, error, go } = useAction(onDone);
  const [note, setNote] = useState("");
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      icon="view"
      title="مراجعة طلب الانتقال"
      subtitle={`من «${PHASE_NAMES[tr.from_phase - 1]}» إلى «${PHASE_NAMES[tr.to_phase - 1]}»`}
      footer={
        <>
          <Button
            variant="ghost"
            disabled={pending || note.trim().length < 3}
            onClick={() => go(() => decideAdvance(projectId, tr.id, false, note))}
          >
            <Icon name="back" size={18} />
            إعادة لقائد المشروع
          </Button>
          <Button disabled={pending} onClick={() => go(() => decideAdvance(projectId, tr.id, true, note))}>
            <Icon name="check" size={18} />
            {pending ? "جارٍ الحفظ…" : "اعتماد الانتقال"}
          </Button>
        </>
      }
    >
      <FormError error={error} />
      <span className="text-[14px] text-muted">
        طلب من {tr.requested_by_name ?? "قائد المشروع"} · {formatDateTime(tr.created_at)}
      </span>
      {tr.note && <p className="m-0 text-[14.5px] whitespace-pre-line rounded-[12px] bg-page px-3.5 py-3">{tr.note}</p>}
      {tr.exceptions.length === 0 ? (
        <Caption>كل متطلبات المرحلة مكتملة، بلا استثناءات.</Caption>
      ) : (
        <ul className="m-0 p-0 list-none flex flex-col gap-2">
          {tr.exceptions.map((e) => (
            <li key={e.requirement_id} className="rounded-[12px] bg-warning-bg text-warning px-3.5 py-3 text-[14px] flex flex-col gap-0.5">
              <span className="font-semibold">استثناء: {e.title}</span>
              <span>السبب: {e.reason}</span>
            </li>
          ))}
        </ul>
      )}
      <Field label="ملاحظاتك" hint="مطلوبة عند الإعادة.">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  );
}
