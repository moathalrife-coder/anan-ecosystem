"use client";

import { arCount } from "@/lib/marketing";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Input, Textarea } from "@/components/settings/form";
import { STAGE_LABEL, type StageLevel } from "@/lib/roles";
import { formatDateTime } from "@/lib/format";
import { COMMITTEES, COMMITTEE_LABEL, RATINGS, TEAM_STATUS_LABEL, TEAM_STATUS_TONE, type Committee, type TeamStatus } from "@/lib/team";
import type { DirectoryPerson, Member, TeamApproval } from "@/lib/data/team";
import { decideTeam, saveTeam, submitTeam } from "@/app/(app)/projects/[id]/team/actions";

type M = { user_id: string; committee: Committee; is_head: boolean };

const STEP_NAME: Record<string, string> = { author: "رفع الفريق", stage_leader: "قائد المرحلة", project_manager: "مدير المشاريع" };
const DECISION_NAME: Record<string, string> = { submit: "رُفع للاعتماد", approve: "اعتمد", return: "أعاده للتعديل" };

export function TeamBoard({
  projectId,
  status,
  active: activeInit,
  members: membersInit,
  directory,
  canEdit,
  canSubmit,
  canDecide,
  approvals,
}: {
  projectId: string;
  status: TeamStatus;
  active: Committee[];
  members: Member[];
  directory: DirectoryPerson[];
  canEdit: boolean;
  canSubmit: boolean;
  canDecide: boolean;
  approvals: TeamApproval[];
}) {
  const router = useRouter();
  const [active, setActive] = useState<Committee[]>(activeInit);
  const [members, setMembers] = useState<M[]>(membersInit.map(({ user_id, committee, is_head }) => ({ user_id, committee, is_head })));
  const [dirty, setDirty] = useState(false);
  const [picking, setPicking] = useState<Committee | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const names = useMemo(() => {
    const m: Record<string, string> = {};
    directory.forEach((p) => (m[p.user_id] = p.full_name));
    membersInit.forEach((p) => (m[p.user_id] ??= p.full_name));
    return m;
  }, [directory, membersInit]);

  const change = (a: Committee[], ms: M[]) => {
    setActive(a);
    setMembers(ms);
    setDirty(true);
  };

  const of = (c: Committee) => members.filter((m) => m.committee === c);
  const activeDefs = COMMITTEES.filter((c) => active.includes(c.key));
  const inactiveDefs = COMMITTEES.filter((c) => !active.includes(c.key));
  const noMembers = activeDefs.filter((c) => of(c.key).length === 0).length;
  const noHead = activeDefs.filter((c) => of(c.key).length > 0 && !of(c.key).some((m) => m.is_head)).length;
  const ready = noMembers === 0 && noHead === 0;
  const people = Array.from(new Set(members.map((m) => m.user_id)));
  const lastReturn = approvals.find((a) => a.decision === "return");

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      setDirty(false);
      after?.();
      router.refresh();
    });

  const payload = () => ({ project: projectId, active, members });

  return (
    <>
      <div className="rounded-[20px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-wrap items-center gap-3">
        <span className="w-10 h-10 rounded-[12px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
          <Icon name="users" size={22} />
        </span>
        <div className="flex-1 min-w-[200px] flex flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[16px]">حالة الفريق</span>
            <Badge tone={TEAM_STATUS_TONE[status]}>{TEAM_STATUS_LABEL[status]}</Badge>
          </span>
          <span className="text-[13px] text-muted">
            {status === "approved"
              ? "اعتُمد الفريق ووصل لكل مشرف إشعار التكليف، ولكل مسؤول لجنة مهمة رفع الخطة."
              : "اختر لكل لجنة مشرفيها ومسؤولها، ثم ارفع الفريق لاعتماد قائد المرحلة ثم مدير المشاريع."}
          </span>
        </div>
        {canDecide && (
          <Button onClick={() => setDeciding(true)}>
            <Icon name="view" size={18} />
            مراجعة الفريق واعتماده
          </Button>
        )}
      </div>

      {status === "returned" && lastReturn?.note && (
        <div className="rounded-[20px] bg-warning-bg text-[#8f5a00] p-4 flex gap-3">
          <Icon name="warning" size={22} />
          <div className="flex flex-col gap-0.5">
            <span className="font-semibold text-[15px]">أعاده {lastReturn.actor ?? STEP_NAME[lastReturn.step]} للتعديل</span>
            <span className="text-[14px] whitespace-pre-line">{lastReturn.note}</span>
          </div>
        </div>
      )}

      <FormError error={error} />

      <div className="flex flex-col tabs:flex-row gap-4 items-start">
        <div className="flex-1 min-w-0 w-full flex flex-col gap-4">
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
            {activeDefs.map((c) => {
              const ms = of(c.key);
              const head = ms.some((m) => m.is_head);
              return (
                <Card key={c.key} className="gap-3!">
                  <div className="flex items-start gap-3">
                    <span className="w-10 h-10 rounded-[12px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
                      <Icon name={c.icon} size={22} />
                    </span>
                    <div className="flex-1 min-w-0 flex flex-col">
                      <Link href={`/projects/${projectId}/committees/${c.key}`} className="font-semibold text-[15px] hover:text-blue no-underline text-inherit">
                        {c.label} <span className="text-[13px] text-blue font-normal">· الخطة</span>
                      </Link>
                      <span className={`text-[13px] ${ms.length === 0 || !head ? "text-[#8f5a00]" : "text-muted"}`}>
                        {ms.length === 0 ? "بدون أعضاء" : `${ms.length === 1 ? "عضو واحد" : `${ms.length} أعضاء`}${head ? "" : " · بلا مسؤول"}`}
                      </span>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => change(active.filter((x) => x !== c.key), members.filter((m) => m.committee !== c.key))}
                        className="min-h-10 px-2 text-[13px] text-muted hover:text-danger cursor-pointer"
                      >
                        إيقاف
                      </button>
                    )}
                  </div>
                  {ms.length === 0 ? (
                    <Caption>لا أعضاء بعد.</Caption>
                  ) : (
                    <ul className="m-0 p-0 list-none flex flex-col">
                      {ms.map((m) => (
                        <li key={m.user_id} className="flex flex-wrap items-center gap-2 py-2 border-t border-line first:border-t-0">
                          <span className="w-8 h-8 rounded-full bg-page inline-flex items-center justify-center text-[13px] font-semibold flex-none">
                            {(names[m.user_id] ?? "؟").charAt(0)}
                          </span>
                          <span className="flex-1 min-w-[120px] text-[14.5px]">{names[m.user_id] ?? "مشرف"}</span>
                          {m.is_head ? (
                            <Badge tone="info">مسؤول اللجنة</Badge>
                          ) : (
                            canEdit && (
                              <button
                                type="button"
                                onClick={() =>
                                  change(
                                    active,
                                    members.map((x) => (x.committee === c.key ? { ...x, is_head: x.user_id === m.user_id } : x)),
                                  )
                                }
                                className="min-h-10 px-2 text-[13px] font-semibold text-blue cursor-pointer"
                              >
                                تعيينه مسؤولاً
                              </button>
                            )
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              aria-label={`إزالة ${names[m.user_id] ?? ""} من ${c.label}`}
                              onClick={() => change(active, members.filter((x) => !(x.committee === c.key && x.user_id === m.user_id)))}
                              className="w-10 h-10 rounded-[10px] inline-flex items-center justify-center text-muted hover:bg-danger-bg hover:text-danger cursor-pointer"
                            >
                              <Icon name="close" size={18} />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {canEdit && (
                    <Button variant="ghost" onClick={() => setPicking(c.key)}>
                      <Icon name="plus" size={18} />
                      إضافة من الدليل
                    </Button>
                  )}
                </Card>
              );
            })}
          </div>

          {inactiveDefs.length > 0 && (
            <Card>
              <span className="text-[14px] text-muted">غير مفعّلة في هذا المشروع:</span>
              <Caption>اللجنة الموقوفة يتوقف كل ما يخصها بعد الحفظ: لا تُطلب متطلباتها، وتُلغى مهامها وطلبات احتياجها وتصاميمها المفتوحة، ولا يُصرف من بندها.</Caption>
              <div className="flex flex-wrap gap-2">
                {inactiveDefs.map((c) =>
                  canEdit ? (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => change([...active, c.key], members)}
                      className="inline-flex items-center gap-1.5 min-h-10 px-3.5 rounded-full text-[14px] border border-line-strong bg-surface cursor-pointer hover:bg-page"
                    >
                      <Icon name={c.icon} size={16} className="text-muted" />
                      {c.label}
                      <span className="text-blue font-semibold">تفعيل</span>
                    </button>
                  ) : (
                    <Badge key={c.key}>{c.label}</Badge>
                  ),
                )}
              </div>
            </Card>
          )}
        </div>

        <aside className="w-full tabs:w-[340px] flex-none flex flex-col gap-4">
          <Card>
            <CardTitle className="text-[16px]!">ملخص الفريق</CardTitle>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[12px] bg-page px-3 py-2.5 flex flex-col">
                <span className="text-[13px] text-muted">المشرفون</span>
                <span className="font-display text-[22px] font-bold">{people.length}</span>
              </div>
              <div className="rounded-[12px] bg-page px-3 py-2.5 flex flex-col">
                <span className="text-[13px] text-muted">اللجان المفعّلة</span>
                <span className="font-display text-[22px] font-bold">{active.length}</span>
              </div>
            </div>
            {people.length === 0 ? (
              <Caption>لم يُختر أي مشرف بعد.</Caption>
            ) : (
              <ul className="m-0 p-0 list-none flex flex-col">
                {people.map((id) => (
                  <li key={id} className="py-2 border-t border-line first:border-t-0 flex flex-col">
                    <span className="text-[14px] font-semibold">{names[id]}</span>
                    <span className="text-[13px] text-muted">
                      {members
                        .filter((m) => m.user_id === id)
                        .map((m) => COMMITTEE_LABEL[m.committee] + (m.is_head ? " (مسؤول)" : ""))
                        .join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {(canEdit || canSubmit) && (
            <Card>
              <CardTitle className="text-[16px]!">قبل الرفع للاعتماد</CardTitle>
              <ul className="m-0 p-0 list-none flex flex-col gap-2 text-[14px]">
                <Check ok={noMembers === 0} text={noMembers === 0 ? "كل لجنة مفعّلة فيها أعضاء" : `${noMembers === 1 ? "لجنة مفعّلة" : `${noMembers} لجان مفعّلة`} بلا أعضاء`} />
                <Check ok={noHead === 0} text={noHead === 0 ? "لكل لجنة مسؤول" : `${noHead === 1 ? "لجنة" : `${noHead} لجان`} بلا مسؤول`} />
                <li className="flex gap-2 text-muted">
                  <Icon name="info" size={18} />
                  تعارض المواعيد يظهر تحت اسم المشرف للعلم، ولا يمنع اختياره.
                </li>
              </ul>
              {canEdit && dirty && (
                <Button variant="ghost" disabled={pending} onClick={() => run(() => saveTeam(payload()))}>
                  <Icon name="check" size={18} />
                  {pending ? "جارٍ الحفظ…" : "حفظ التعديلات"}
                </Button>
              )}
              {canSubmit && (
                <Button size="lg" disabled={pending || !ready} onClick={() => setSubmitting(true)}>
                  <Icon name="send" size={20} />
                  رفع الفريق للاعتماد
                </Button>
              )}
              <Caption>بعد الاعتماد يصل لكل مشرف إشعار التكليف، ولكل مسؤول لجنة مهمة رفع خطة لجنته.</Caption>
            </Card>
          )}

          {approvals.length > 0 && (
            <Card>
              <CardTitle className="text-[16px]!">
                <Icon name="clock" size={22} className="text-blue" />
                سجل الاعتماد
              </CardTitle>
              <ol className="m-0 p-0 list-none flex flex-col">
                {approvals.map((a) => (
                  <li key={a.id} className="py-2 border-t border-line first:border-t-0 flex flex-col gap-0.5 text-[14px]">
                    <span className="font-semibold">
                      {a.actor ?? STEP_NAME[a.step]} · {DECISION_NAME[a.decision] ?? a.decision}
                    </span>
                    <span className="text-[13px] text-muted">{formatDateTime(a.at)}</span>
                    {a.note && <span className="whitespace-pre-line">{a.note}</span>}
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </aside>
      </div>

      {picking && (
        <PickDialog
          committee={picking}
          directory={directory}
          already={of(picking).map((m) => m.user_id)}
          onClose={() => setPicking(null)}
          onPick={(ids) => {
            change(active, [...members, ...ids.map((id) => ({ user_id: id, committee: picking, is_head: false }))]);
            setPicking(null);
          }}
        />
      )}

      {submitting && (
        <SubmitDialog
          pending={pending}
          onClose={() => setSubmitting(false)}
          onSubmit={(note) => run(() => submitTeam({ ...payload(), note }), () => setSubmitting(false))}
          count={people.length}
          committees={active.length}
        />
      )}

      {deciding && (
        <DecideDialog
          pending={pending}
          status={status}
          onClose={() => setDeciding(false)}
          onDecide={(approve, note) => run(() => decideTeam(projectId, approve, note), () => setDeciding(false))}
        />
      )}
    </>
  );
}

function Check({ ok, text }: { ok: boolean; text: string }) {
  return (
    <li className={`flex gap-2 ${ok ? "text-[#0d7a63]" : "text-[#8f5a00]"}`}>
      <Icon name={ok ? "success" : "warning"} size={18} />
      {text}
    </li>
  );
}

const STAGES: StageLevel[] = ["primary", "intermediate", "secondary"];

export function PickDialog({
  committee,
  directory,
  already,
  onClose,
  onPick,
}: {
  committee: Committee;
  directory: DirectoryPerson[];
  already: string[];
  onClose: () => void;
  onPick: (ids: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [stage, setStage] = useState<StageLevel | "">("");
  const [pref, setPref] = useState<Committee | "">("");
  const [rating, setRating] = useState("");
  const [free, setFree] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const shown = directory.filter(
    (p) =>
      (!q.trim() || p.full_name.includes(q.trim())) &&
      (!stage || !p.stage_pref || p.stage_pref === stage) &&
      (!pref || p.committees.includes(pref)) &&
      (!rating || p.rating === rating) &&
      (!free || !p.busy),
  );
  const n = picked.length;
  const any = q || stage || pref || rating || free;
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      icon="users"
      title={`إضافة مشرفين إلى ${COMMITTEE_LABEL[committee]}`}
      subtitle={`يظهر ${shown.length} من ${directory.length} في الدليل`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button disabled={n === 0} onClick={() => onPick(picked)}>
            <Icon name="plus" size={18} />
            {n === 0 ? "اختر مشرفاً" : n === 1 ? "إضافة مشرف واحد" : `إضافة ${n} مشرفين`}
          </Button>
        </>
      }
    >
      <Input type="search" placeholder="ابحث بالاسم" aria-label="ابحث بالاسم" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <select aria-label="المرحلة" value={stage} onChange={(e) => setStage(e.target.value as StageLevel | "")} className="min-h-11 px-2 rounded-[12px] border border-line-strong bg-surface text-[14px]">
          <option value="">كل المراحل</option>
          {STAGES.map((s) => (
            <option key={s} value={s}>{STAGE_LABEL[s]}</option>
          ))}
        </select>
        <select aria-label="اللجنة المفضلة" value={pref} onChange={(e) => setPref(e.target.value as Committee | "")} className="min-h-11 px-2 rounded-[12px] border border-line-strong bg-surface text-[14px]">
          <option value="">كل اللجان المفضلة</option>
          {COMMITTEES.map((c) => (
            <option key={c.key} value={c.key}>يفضّل {c.short}</option>
          ))}
        </select>
        {directory.some((p) => p.rating) && (
          <select aria-label="التقييم" value={rating} onChange={(e) => setRating(e.target.value)} className="min-h-11 px-2 rounded-[12px] border border-line-strong bg-surface text-[14px]">
            <option value="">كل التقييمات</option>
            {RATINGS.map((r) => (
              <option key={r} value={r}>تقييم {r}</option>
            ))}
          </select>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={free}
          onClick={() => setFree(!free)}
          className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 rounded-full text-[14px] font-semibold border cursor-pointer ${
            free ? "bg-blue text-white border-blue" : "bg-surface border-line-strong"
          }`}
        >
          {free && <Icon name="check" size={16} />}
          متاح في تاريخ المشروع
        </button>
        {any && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              setStage("");
              setPref("");
              setRating("");
              setFree(false);
            }}
            className="min-h-10 px-2 text-[14px] text-blue font-semibold cursor-pointer"
          >
            مسح الفلاتر
          </button>
        )}
      </div>
      {shown.length === 0 ? (
        <Caption>لا مشرفين بهذه الفلاتر. يضيف مدير المشاريع المشرفين من الإعدادات.</Caption>
      ) : (
        <ul className="m-0 p-0 list-none flex flex-col border border-line rounded-[12px] overflow-hidden">
          {shown.map((p) => {
            const inSel = already.includes(p.user_id);
            const on = inSel || picked.includes(p.user_id);
            return (
              <li key={p.user_id} className="border-t border-line first:border-t-0">
                <label className={`flex items-start gap-3 px-3 py-2.5 min-h-12 ${inSel ? "opacity-65" : "cursor-pointer hover:bg-page"} ${on && !inSel ? "bg-blue-tint" : ""}`}>
                  <input
                    type="checkbox"
                    className="mt-1 w-5 h-5 accent-[var(--color-blue)]"
                    checked={on}
                    disabled={inSel}
                    onChange={() => setPicked((x) => (x.includes(p.user_id) ? x.filter((y) => y !== p.user_id) : [...x, p.user_id]))}
                  />
                  <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <span className="font-semibold text-[14.5px]">
                      {p.full_name}
                      {inSel && <span className="font-normal text-[13px] text-muted"> · في اللجنة</span>}
                    </span>
                    <span className="text-[13px] text-muted">
                      {p.stage_pref ? STAGE_LABEL[p.stage_pref] : "كل المراحل"}
                      {p.committees.length > 0 && ` · يفضّل ${p.committees.map((c) => COMMITTEES.find((x) => x.key === c)?.short).join("، ")}`}
                      {p.rating && ` · تقييم ${p.rating}`}
                    </span>
                    {p.busy && (
                      <span className="text-[13px] text-[#8f5a00] inline-flex items-center gap-1">
                        <Icon name="warning" size={14} />
                        مكلّف في مشروع آخر بنفس التاريخ: {p.busy}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

function SubmitDialog({
  pending,
  count,
  committees,
  onClose,
  onSubmit,
}: {
  pending: boolean;
  count: number;
  committees: number;
  onClose: () => void;
  onSubmit: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      icon="send"
      title="رفع الفريق للاعتماد"
      subtitle={`${arCount(count, ["مشرف واحد", "مشرفان", "مشرفين", "مشرفاً"])} في ${arCount(committees, ["لجنة واحدة", "لجنتين", "لجان", "لجنة"])}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button disabled={pending} onClick={() => onSubmit(note)}>
            <Icon name="send" size={18} />
            {pending ? "جارٍ الرفع…" : "رفع للاعتماد"}
          </Button>
        </>
      }
    >
      <Caption>يصل لقائد المرحلة ليعتمده، ثم لمدير المشاريع. لا يُعدّل الفريق حتى يُقرَّر فيه.</Caption>
      <Field label="رسالة لقائد المرحلة (اختياري)">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  );
}

function DecideDialog({
  pending,
  status,
  onClose,
  onDecide,
}: {
  pending: boolean;
  status: TeamStatus;
  onClose: () => void;
  onDecide: (approve: boolean, note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      icon="users"
      title="قرارك على الفريق"
      subtitle={status === "stage_review" ? "بعد اعتمادك يصل لمدير المشاريع" : "اعتمادك نهائي ويصل التكليف للمشرفين"}
      footer={
        <>
          <Button variant="ghost" disabled={pending || note.trim().length < 3} onClick={() => onDecide(false, note)}>
            <Icon name="back" size={18} />
            إعادة لقائد المشروع
          </Button>
          <Button disabled={pending} onClick={() => onDecide(true, note)}>
            <Icon name="check" size={18} />
            {pending ? "جارٍ الحفظ…" : "اعتماد الفريق"}
          </Button>
        </>
      }
    >
      <Caption>راجع اللجان وأعضاءها في الصفحة، ثم اعتمد أو أعِد بملاحظة.</Caption>
      <Field label="ملاحظاتك" hint="مطلوبة عند الإعادة.">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  );
}
