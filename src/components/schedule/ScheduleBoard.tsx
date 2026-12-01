"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Group, Input, Select, Textarea } from "@/components/settings/form";
import { COMMITTEES, committeeOf, type Committee } from "@/lib/team";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  CLOSES, DURS, END_OPTS, PREPS, SEND_TO, TIME_OPTS, dayName, durTxt, fmtTime,
  type Meeting, type Segment, type Window,
} from "@/lib/schedule";
import type { MeetingRequest, ScheduleData } from "@/lib/data/schedule";
import {
  deleteMeeting, requestMeetingChange, resetProgram, saveDefaults, saveMeeting, saveProgram, sendSchedule,
} from "@/app/(app)/projects/[id]/schedule/actions";

type Seg = Segment;
type WinTarget = { kind: "tpl" } | { kind: "new" } | { kind: "meeting"; id: string };

const sum = (l: Seg[]) => l.reduce((a, s) => a + s.duration_min, 0);

export function ScheduleBoard({
  projectId,
  data,
  canEdit,
  active,
  expectedMeetings,
  startsOn,
  endsOn,
  locked,
}: {
  projectId: string;
  data: ScheduleData;
  canEdit: boolean;
  active: Committee[];
  expectedMeetings: number | null;
  startsOn: string | null;
  endsOn: string | null;
  /** أُرسل الجدول للفريق والمشروع جارٍ: تغيير التاريخ والإضافة والحذف تحتاج اعتماداً */
  locked: boolean;
}) {
  const router = useRouter();
  const { schedule, meetings, types, requests } = data;
  const reqOf = (id: string) => requests.find((r) => r.meeting_id === id) ?? null;
  const adds = requests.filter((r) => r.action === "add");
  const reqHref = (r: MeetingRequest) => `/projects/${projectId}/changes?c=${r.id}`;
  const [sec, setSec] = useState<"meets" | "prog">("meets");
  const [pi, setPi] = useState<string | null>(null);
  const [segDlg, setSegDlg] = useState<{ index: number | null } | null>(null);
  const [winDlg, setWinDlg] = useState<WinTarget | null>(null);
  const [sendDlg, setSendDlg] = useState(false);
  const [expDlg, setExpDlg] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const typeOf = useMemo(() => Object.fromEntries(types.map((t) => [t.id, t])), [types]);
  const tplSegs: Seg[] = data.segments.filter((s) => s.meeting_id === null);
  const ownSegs = (id: string) => data.segments.filter((s) => s.meeting_id === id);
  const segsOf = (m: Meeting | null): Seg[] => (m && m.own_program ? ownSegs(m.id) : tplSegs);
  const winOf = (m: Meeting | null): Window => m ?? schedule;
  const over = (m: Meeting) => sum(segsOf(m)) > m.end_min - m.start_min;

  const cur = pi ? meetings.find((m) => m.id === pi) ?? null : null;
  const W = winOf(cur);
  const cap = W.end_min - W.start_min;
  const curSegs = segsOf(cur);
  const total = sum(curSegs);
  const left = cap - total;
  const anyOver = meetings.some(over);
  const nOf = (id: string) => meetings.findIndex((m) => m.id === id) + 1;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      after?.();
      router.refresh();
    });

  const strip = (l: Seg[]) => l.map(({ title, type_id, duration_min, committee, note }) => ({ title, type_id, duration_min, committee: committee as Committee | null, note }));
  const writeProgram = (list: Seg[], after?: () => void) => run(() => saveProgram(projectId, cur ? cur.id : null, strip(list)), after);
  const move = (i: number, d: -1 | 1) => {
    const l = curSegs.slice();
    [l[i], l[i + d]] = [l[i + d], l[i]];
    writeProgram(l);
  };

  const status = schedule.sent_version === 0
    ? { tone: "neutral" as const, label: "لم يُرسل للفريق بعد" }
    : schedule.changed_since_sent
      ? { tone: "warning" as const, label: `فيه تعديلات بعد النسخة ${schedule.sent_version}` }
      : { tone: "success" as const, label: `أُرسلت النسخة ${schedule.sent_version}` };

  const rows = curSegs.map((s, i) => {
    const from = W.start_min + sum(curSegs.slice(0, i));
    return { s, i, from, to: from + s.duration_min };
  });

  return (
    <>
      <div className="rounded-[16px] bg-surface shadow-[var(--shadow-card)] p-4 flex flex-wrap items-center gap-3">
        <span className="w-10 h-10 rounded-[12px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
          <Icon name="calendar" size={22} />
        </span>
        <div className="flex-1 min-w-[200px] flex flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[16px]">الجدول</span>
            <Badge tone={status.tone}>{status.label}</Badge>
          </span>
          <span className="text-[13px] text-muted">
            {locked
              ? `آخر إرسال ${formatDateTime(schedule.sent_at!)}. تغيير تاريخ لقاء أو إضافته أو حذفه يحتاج اعتماد قائد المرحلة ثم مدير المشاريع، أما الوقت والمكان والبرنامج فتُحفظ مباشرة.`
              : schedule.sent_at
                ? `آخر إرسال ${formatDateTime(schedule.sent_at)}. أي تعديل بعده يصل الفريق حين ترسل التحديث.`
                : "يضعه قائد المشروع أول التخطيط ويرسله للفريق، لأن اللجان تخطط عليه."}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => setExpDlg(true)}>
            <Icon name="export" size={18} />
            تصدير
          </Button>
          {canEdit && (
            <Button onClick={() => setSendDlg(true)} disabled={meetings.length === 0}>
              <Icon name="send" size={18} />
              {schedule.sent_version === 0 ? "إرسال الجدول للفريق" : "إرسال التحديث"}
            </Button>
          )}
        </div>
      </div>

      <FormError error={error} />

      <div role="tablist" aria-label="أقسام الجدول" className="flex flex-wrap gap-1 bg-blue-tint rounded-[12px] p-1 self-start">
        {([["meets", "جدول اللقاءات", "calendar"], ["prog", "برنامج اللقاء", "clock"]] as const).map(([k, label, icon]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={sec === k}
            onClick={() => setSec(k)}
            className={`inline-flex items-center gap-2 min-h-10 px-3.5 rounded-[9px] text-[14px] font-semibold cursor-pointer ${
              sec === k ? "bg-surface text-navy shadow-[0_1px_2px_rgba(15,26,44,.08)]" : "text-muted"
            }`}
          >
            <Icon name={icon} size={18} />
            {label}
          </button>
        ))}
      </div>

      {sec === "meets" ? (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>
              <Icon name="calendar" size={22} className="text-blue" />
              لقاءات المشروع
            </CardTitle>
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => setWinDlg({ kind: "tpl" })}>
                  <Icon name="settings" size={16} />
                  الوقت والمقر الافتراضي
                </Button>
                <Button onClick={() => setWinDlg({ kind: "new" })}>
                  <Icon name="plus" size={16} />
                  إضافة لقاء
                </Button>
              </div>
            )}
          </div>
          <Caption>
            الوقت الافتراضي {fmtTime(schedule.start_min)} إلى {fmtTime(schedule.end_min)}
            {schedule.base_place ? `، في ${schedule.base_place}` : ""}.
            {expectedMeetings ? ` عدد اللقاءات في البطاقة ${expectedMeetings}، والمضاف ${meetings.length}.` : ""}
          </Caption>

          {meetings.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-line-strong p-6 text-center text-[14px] text-muted">
              لا لقاءات بعد.{canEdit ? " أضف اللقاء الأول، وسيأخذ الوقت والمقر الافتراضي." : ""}
            </div>
          ) : (
            <ul className="flex flex-col">
              {meetings.map((m, k) => {
                const o = over(m);
                const outside = (startsOn && m.meeting_date < startsOn) || (endsOn && m.meeting_date > endsOn);
                const rq = reqOf(m.id);
                return (
                  <li key={m.id} className="border-t border-line first:border-t-0">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                      <span className="w-11 h-11 rounded-[12px] bg-blue-tint text-blue inline-flex flex-col items-center justify-center flex-none leading-none">
                        <span className="text-[11px]">لقاء</span>
                        <span className="font-display font-bold text-[16px]">{k + 1}</span>
                      </span>
                      <div className="flex-1 min-w-[180px] flex flex-col gap-0.5">
                        <span className="font-semibold text-[15px]">
                          {dayName(m.meeting_date)} {formatDate(m.meeting_date)}
                        </span>
                        <span className="text-[13px] text-muted">
                          اللقاء {fmtTime(m.start_min)} – {fmtTime(m.end_min)}
                          {m.prep_min || m.close_min ? ` · الفريق ${fmtTime(m.start_min - m.prep_min)} – ${fmtTime(m.end_min + m.close_min)}` : ""}
                        </span>
                        <span className="text-[13px] text-muted inline-flex items-center gap-1">
                          <Icon name="flag" size={14} />
                          {m.place ?? schedule.base_place ?? "مقر اللقاءات"}
                        </span>
                        {outside && <span className="text-[13px] text-[#8f5a00]">خارج مدة المشروع في البطاقة.</span>}
                        {rq && (
                          <Link href={reqHref(rq)} className="text-[13px] text-[#8f5a00] font-semibold inline-flex items-center gap-1 underline-offset-2 hover:underline min-h-6">
                            <Icon name="clock" size={14} />
                            {rq.action === "delete"
                              ? "طلب حذف بانتظار الاعتماد"
                              : `طلب نقله إلى ${dayName(rq.date!)} ${formatDate(rq.date!)} بانتظار الاعتماد`}
                          </Link>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={o ? "danger" : m.own_program ? "info" : "neutral"}>
                          {o ? "البرنامج أطول من وقت اللقاء" : m.own_program ? "برنامج خاص" : "القالب العام"}
                        </Badge>
                        <Button variant="ghost" onClick={() => { setPi(m.id); setSec("prog"); }}>
                          <Icon name="clock" size={16} />
                          البرنامج
                        </Button>
                        {canEdit && (
                          <Button variant="ghost" onClick={() => setWinDlg({ kind: "meeting", id: m.id })} aria-label={`تعديل اللقاء ${k + 1}`}>
                            <Icon name="edit" size={16} />
                            تعديل
                          </Button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {adds.length > 0 && (
            <ul className="flex flex-col gap-2">
              {adds.map((r) => (
                <li key={r.id}>
                  <Link href={reqHref(r)} className="flex flex-wrap items-center gap-3 rounded-[12px] border border-dashed border-line-strong p-3 text-[14px] hover:bg-page">
                    <Icon name="plus" size={18} className="text-muted" />
                    <span className="flex-1 min-w-[160px]">
                      لقاء جديد {r.date ? `${dayName(r.date)} ${formatDate(r.date)}` : ""}
                    </span>
                    <Badge tone="warning">بانتظار الاعتماد</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Caption>
            «اللقاء» وقت المشاركين وفيه يُبنى البرنامج. «الفريق» يضيف وقت الإعداد قبله والإغلاق بعده، ولا يدخلان البرنامج الرئيسي.
          </Caption>
        </Card>
      ) : (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>
              <Icon name="clock" size={22} className="text-blue" />
              برنامج اللقاء
            </CardTitle>
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => setWinDlg(cur ? { kind: "meeting", id: cur.id } : { kind: "tpl" })}>
                  <Icon name="settings" size={16} />
                  وقت اللقاء
                </Button>
                <Button onClick={() => setSegDlg({ index: null })} disabled={left < 15}>
                  <Icon name="plus" size={16} />
                  إضافة فقرة
                </Button>
              </div>
            )}
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1 -mb-1">
            {[null, ...meetings].map((m) => {
              const on = (m?.id ?? null) === pi;
              const label = m ? `اللقاء ${nOf(m.id)}${over(m) ? " ⚠" : m.own_program ? " ●" : ""}` : "القالب العام";
              return (
                <button
                  key={m?.id ?? "tpl"}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPi(m?.id ?? null)}
                  className={`flex-none min-h-10 px-3.5 rounded-full text-[14px] font-semibold border cursor-pointer ${
                    on ? "bg-navy text-white border-navy" : "bg-surface text-navy border-line-strong"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="rounded-[12px] bg-page p-3 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
              <span className="font-semibold">
                وقت اللقاء: {fmtTime(W.start_min)} – {fmtTime(W.end_min)} ({durTxt(cap)})
              </span>
              <span className="text-muted">المستخدم {durTxt(total)} من {durTxt(cap)}</span>
            </div>
            <span className="h-2 rounded-full bg-surface-2 overflow-hidden" aria-hidden>
              <span
                className="block h-full rounded-full"
                style={{ width: `${Math.min(100, Math.round((total / cap) * 100))}%`, background: left < 0 ? "#c22b33" : left === 0 ? "#1baf7a" : "#3560ac" }}
              />
            </span>
            <span className={`text-[13px] ${left < 0 ? "text-danger font-semibold" : "text-muted"}`}>
              {left < 0
                ? `البرنامج أطول من وقت اللقاء بـ${durTxt(-left)}. احذف أو اختصر فقرات، أو مدّد وقت اللقاء.`
                : left === 0
                  ? "البرنامج يملأ وقت اللقاء بالضبط."
                  : `متبقٍ ${durTxt(left)}. لا يمكن أن يتجاوز البرنامج وقت اللقاء.`}
            </span>
          </div>

          {cur && (
            <div className="rounded-[12px] bg-blue-tint p-3 flex flex-wrap items-center justify-between gap-2 text-[14px]">
              <span>
                {cur.own_program
                  ? "هذا اللقاء له برنامج خاص مختلف عن القالب."
                  : "هذا اللقاء يتبع القالب العام. أي تعديل هنا يجعله برنامجاً خاصاً به."}
              </span>
              {canEdit && cur.own_program && (
                <Button variant="ghost" disabled={pending} onClick={() => run(() => resetProgram(projectId, cur.id))}>
                  <Icon name="back" size={16} />
                  الرجوع للقالب العام
                </Button>
              )}
            </div>
          )}

          <ol className="flex flex-col gap-2">
            {W.prep_min > 0 && <TeamRow from={W.start_min - W.prep_min} to={W.start_min} name="الإعداد" note="تجهيز المكان، واستلام الاحتياجات، وتوزيع المهام" />}
            {rows.length === 0 && (
              <li className="rounded-[12px] border border-dashed border-line-strong p-5 text-center text-[14px] text-muted">
                لا فقرات بعد.{canEdit ? " أضف الفقرة الأولى، وتُحسب الأوقات تلقائياً." : ""}
              </li>
            )}
            {rows.map(({ s, i, from, to }) => {
              const ty = s.type_id ? typeOf[s.type_id] : null;
              return (
                <li key={s.id ?? i} className="flex items-stretch gap-3 rounded-[12px] border border-line bg-surface overflow-hidden">
                  <span className="w-1.5 flex-none" style={{ background: ty?.color ?? "#c5cfe0" }} aria-hidden />
                  <span className="flex flex-col justify-center py-2 w-[68px] flex-none text-[13px]">
                    <b className="text-navy">{fmtTime(from)}</b>
                    <span className="text-muted">إلى {fmtTime(to)}</span>
                  </span>
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setSegDlg({ index: i })}
                    className="flex-1 min-w-0 text-start py-2 flex flex-col gap-0.5 cursor-pointer disabled:cursor-default"
                  >
                    <span className="font-semibold text-[15px]">{s.title}</span>
                    <span className="text-[13px] text-muted flex flex-wrap gap-x-2">
                      <span>{ty?.title ?? "أخرى"}</span>
                      <span>· {durTxt(s.duration_min)}</span>
                      <span>· {committeeOf(s.committee as Committee | null)}</span>
                    </span>
                    {s.note && <span className="text-[13px] text-muted">{s.note}</span>}
                  </button>
                  {canEdit && (
                    <span className="flex flex-col justify-center pe-1">
                      <button type="button" aria-label="تحريك للأعلى" disabled={i === 0 || pending} onClick={() => move(i, -1)}
                        className="w-10 h-9 inline-flex items-center justify-center rounded-[8px] text-muted hover:bg-page disabled:opacity-30 cursor-pointer">
                        <Icon name="up" size={16} />
                      </button>
                      <button type="button" aria-label="تحريك للأسفل" disabled={i === rows.length - 1 || pending} onClick={() => move(i, 1)}
                        className="w-10 h-9 inline-flex items-center justify-center rounded-[8px] text-muted hover:bg-page disabled:opacity-30 cursor-pointer">
                        <Icon name="down" size={16} />
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
            {canEdit && left >= 15 && rows.length > 0 && (
              <li>
                <button type="button" onClick={() => setSegDlg({ index: null })}
                  className="w-full min-h-11 rounded-[12px] border border-dashed border-blue text-blue text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer">
                  <Icon name="plus" size={16} />
                  إضافة فقرة · متبقٍ {durTxt(left)}
                </button>
              </li>
            )}
            {W.close_min > 0 && <TeamRow from={W.end_min} to={W.end_min + W.close_min} name="الإغلاق" note="الترتيب، وتسليم العهدة والمستودع، واجتماع قصير" />}
          </ol>
        </Card>
      )}

      {segDlg && (
        <SegmentDialog
          key={`${pi}-${segDlg.index}`}
          seg={segDlg.index === null ? null : curSegs[segDlg.index]}
          where={cur ? `في برنامج اللقاء ${nOf(cur.id)}` : "في القالب العام"}
          avail={cap - total + (segDlg.index === null ? 0 : curSegs[segDlg.index].duration_min)}
          types={types}
          active={active}
          pending={pending}
          onClose={() => setSegDlg(null)}
          onSave={(s) => {
            const l = curSegs.slice();
            if (segDlg.index === null) l.push(s);
            else l[segDlg.index] = s;
            writeProgram(l, () => setSegDlg(null));
          }}
          onDelete={segDlg.index === null ? undefined : () => writeProgram(curSegs.filter((_, j) => j !== segDlg.index), () => setSegDlg(null))}
        />
      )}

      {winDlg && (
        <WindowDialog
          key={JSON.stringify(winDlg)}
          target={winDlg}
          schedule={schedule}
          meeting={winDlg.kind === "meeting" ? meetings.find((m) => m.id === winDlg.id) ?? null : null}
          number={winDlg.kind === "meeting" ? nOf(winDlg.id) : meetings.length + 1}
          locked={locked}
          request={winDlg.kind === "meeting" ? reqOf(winDlg.id) : null}
          progLen={winDlg.kind === "meeting" ? sum(segsOf(meetings.find((m) => m.id === winDlg.id) ?? null)) : sum(tplSegs)}
          pending={pending}
          onClose={() => setWinDlg(null)}
          onSaveDefaults={(w, place) =>
            run(() => saveDefaults(projectId, w, place), () => setWinDlg(null))}
          onSaveMeeting={(id, date, w, place, notify) =>
            run(() => saveMeeting({ project: projectId, meeting: id, date, win: w, place, notifyLogistics: notify }), () => setWinDlg(null))}
          onDelete={(id) =>
            run(() => deleteMeeting(projectId, id), () => { setWinDlg(null); if (pi === id) setPi(null); })}
          onRequest={(action, id, date, w, place, reason) =>
            run(() => requestMeetingChange({ project: projectId, meeting: id, action, date, win: w, place, reason }), () => setWinDlg(null))}
        />
      )}

      {sendDlg && (
        <SendDialog
          version={schedule.sent_version + 1}
          blocked={anyOver}
          pending={pending}
          onClose={() => setSendDlg(false)}
          onSend={(to, note) => run(() => sendSchedule(projectId, to, note), () => setSendDlg(false))}
        />
      )}

      <ExportDialog open={expDlg} onClose={() => setExpDlg(false)} projectId={projectId} meetings={meetings} current={pi} />
    </>
  );
}

function TeamRow({ from, to, name, note }: { from: number; to: number; name: string; note: string }) {
  return (
    <li className="flex items-center gap-3 rounded-[12px] bg-[#eef1f6] text-muted px-3 py-2">
      <span className="flex flex-col w-[68px] flex-none text-[13px]">
        <b>{fmtTime(from)}</b>
        <span>إلى {fmtTime(to)}</span>
      </span>
      <span className="flex-1 min-w-0 flex flex-col">
        <span className="font-semibold text-[14px]">{name}</span>
        <span className="text-[13px]">{note}</span>
      </span>
      <Badge tone="neutral">للفريق فقط</Badge>
    </li>
  );
}

function SegmentDialog({
  seg, where, avail, types, active, pending, onClose, onSave, onDelete,
}: {
  seg: Seg | null;
  where: string;
  avail: number;
  types: ScheduleData["types"];
  active: Committee[];
  pending: boolean;
  onClose: () => void;
  onSave: (s: Seg) => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState(seg?.title ?? "");
  const [type, setType] = useState<string | null>(seg?.type_id ?? types[0]?.id ?? null);
  const [dur, setDur] = useState(seg?.duration_min ?? Math.min(30, Math.max(15, Math.floor(avail / 15) * 15)));
  const [cm, setCm] = useState<string>(seg?.committee ?? "");
  const [note, setNote] = useState(seg?.note ?? "");
  const tooLong = dur > avail;
  const cms = COMMITTEES.filter((c) => active.includes(c.key) || c.key === seg?.committee);
  const valid = title.trim().length >= 2 && !tooLong;

  return (
    <Modal
      open
      onClose={onClose}
      title={seg ? "تعديل الفقرة" : "فقرة جديدة"}
      subtitle={where}
      icon="clock"
      size="lg"
      footer={
        <div className={`flex flex-wrap gap-2 w-full ${onDelete ? "justify-between" : "justify-end"}`}>
          {onDelete && (
            <Button variant="ghost" onClick={onDelete} disabled={pending}>
              <Icon name="trash" size={16} />
              حذف الفقرة
            </Button>
          )}
          <span className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>إلغاء</Button>
            <Button
              disabled={!valid || pending}
              onClick={() => onSave({ title: title.trim(), type_id: type, duration_min: dur, committee: cm || null, note: note.trim() || null })}
            >
              {seg ? "حفظ" : "إضافة"}
            </Button>
          </span>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="اسم الفقرة">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: استقبال المشاركين" maxLength={120} />
        </Field>
        <Group label="النوع" hint="أنواع الفقرات وألوانها تُعدَّل من الإعدادات، في القوالب.">
          <div className="flex flex-wrap gap-2">
            {types.map((ty) => (
              <Pill key={ty.id} on={type === ty.id} onClick={() => setType(ty.id)}>
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: ty.color ?? "#c5cfe0" }} aria-hidden />
                {ty.title}
              </Pill>
            ))}
          </div>
        </Group>
        <Group label="المدة" hint={`من ربع ساعة إلى ثلاث ساعات، بخطوات ربع ساعة. المتاح الآن: ${durTxt(Math.max(0, avail))}.`}>
          <div className="flex flex-wrap gap-2">
            {DURS.map((d) => (
              <Pill key={d} on={dur === d} onClick={() => setDur(d)}>{durTxt(d)}</Pill>
            ))}
          </div>
        </Group>
        {tooLong && (
          <div className="rounded-[12px] bg-danger-bg text-danger p-3 text-[14px] flex gap-2">
            <Icon name="warning" size={18} />
            هذه المدة تتجاوز وقت اللقاء بـ{durTxt(dur - avail)}. اختر مدة أقصر، أو اختصر فقرة أخرى.
          </div>
        )}
        <Field label="اللجنة المسؤولة" hint={`تظهر الفقرة في صفحة ${cm ? committeeOf(cm as Committee) : "قيادة المشروع"} لتخطط لها.`}>
          <Select value={cm} onChange={(e) => setCm(e.target.value)}>
            <option value="">قيادة المشروع</option>
            {cms.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </Select>
        </Field>
        <Field label="ملاحظة للفريق (اختياري)">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: المجموعات تدخل بالترتيب" maxLength={500} />
        </Field>
      </div>
    </Modal>
  );
}

function WindowDialog({
  target, schedule, meeting, number, progLen, locked, request, pending, onClose, onSaveDefaults, onSaveMeeting, onDelete, onRequest,
}: {
  target: WinTarget;
  schedule: ScheduleData["schedule"];
  meeting: Meeting | null;
  number: number;
  progLen: number;
  locked: boolean;
  request: MeetingRequest | null;
  pending: boolean;
  onClose: () => void;
  onSaveDefaults: (w: { start: number; end: number; prep: number; close: number }, place: string) => void;
  onSaveMeeting: (id: string | null, date: string, w: { start: number; end: number; prep: number; close: number }, place: string, notify: boolean) => void;
  onDelete: (id: string) => void;
  onRequest: (
    action: "move" | "add" | "delete", id: string | null, date: string | null,
    w: { start: number; end: number; prep: number; close: number } | null, place: string, reason: string,
  ) => void;
}) {
  const base = meeting ?? schedule;
  const [s, setS] = useState(base.start_min);
  const [e, setE] = useState(base.end_min);
  const [p, setP] = useState(base.prep_min);
  const [c, setC] = useState(base.close_min);
  const [date, setDate] = useState(meeting?.meeting_date ?? "");
  const [other, setOther] = useState(!!meeting?.place);
  const [place, setPlace] = useState(target.kind === "tpl" ? schedule.base_place ?? "" : meeting?.place ?? "");
  const [notify, setNotify] = useState(true);
  const [confirmDel, setConfirmDel] = useState(false);
  const [reason, setReason] = useState("");
  const len = e - s;
  const isTpl = target.kind === "tpl";
  const w = { start: s, end: e, prep: p, close: c };
  const valid = len > 0 && (isTpl || (!!date && (!other || place.trim().length > 1)));
  // بعد إرسال الجدول: التاريخ الجديد أو اللقاء الجديد أو الحذف يذهب للاعتماد
  const ask = locked && !isTpl && (target.kind === "new" || (!!meeting && date !== meeting.meeting_date));
  const askDel = locked && confirmDel;
  const reasonOk = reason.trim().length >= 3;
  const reasonBox = (
    <div className="rounded-[12px] bg-warning-bg p-3 flex flex-col gap-3">
      <p className="m-0 text-[14px] text-[#8f5a00] flex gap-2">
        <Icon name="warning" size={18} className="flex-none mt-0.5" />
        {askDel
          ? "الجدول أُرسل للفريق، فحذف اللقاء يحتاج اعتماد قائد المرحلة ثم مدير المشاريع. يُحذف بعد الاعتماد ويُبلَّغ الفريق."
          : target.kind === "new"
            ? "الجدول أُرسل للفريق، فإضافة لقاء تحتاج اعتماد قائد المرحلة ثم مدير المشاريع. يُضاف بعد الاعتماد ويُبلَّغ الفريق."
            : "الجدول أُرسل للفريق، فتغيير التاريخ يحتاج اعتماد قائد المرحلة ثم مدير المشاريع. يتغيّر بعد الاعتماد ويُبلَّغ الفريق."}
      </p>
      <Field label="سبب التغيير">
        <Textarea value={reason} onChange={(ev) => setReason(ev.target.value)} rows={2} maxLength={500} placeholder="مثال: تعارض مع الاختبارات" />
      </Field>
    </div>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={isTpl ? "الوقت والمقر الافتراضي" : target.kind === "new" ? "لقاء جديد" : `اللقاء ${number}`}
      subtitle={isTpl ? "يُطبَّق على كل لقاء جديد، وعلى برنامج القالب العام" : meeting ? `${dayName(meeting.meeting_date)} ${formatDate(meeting.meeting_date)}` : undefined}
      icon="clock"
      size="lg"
      footer={
        <div className={`flex flex-wrap gap-2 w-full ${meeting ? "justify-between" : "justify-end"}`}>
          {meeting && !request && (
            confirmDel ? (
              <Button
                className="bg-danger! hover:bg-danger!"
                onClick={() => (locked ? onRequest("delete", meeting.id, null, null, "", reason) : onDelete(meeting.id))}
                disabled={pending || (locked && !reasonOk)}
              >
                <Icon name="trash" size={16} />
                {locked ? "إرسال طلب الحذف" : "تأكيد حذف اللقاء"}
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => setConfirmDel(true)}>
                <Icon name="trash" size={16} />
                حذف اللقاء
              </Button>
            )
          )}
          <span className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>إلغاء</Button>
            {!askDel && (
              <Button
                disabled={!valid || pending || (ask && !reasonOk)}
                onClick={() =>
                  isTpl
                    ? onSaveDefaults(w, place)
                    : ask
                      ? onRequest(target.kind === "new" ? "add" : "move", meeting?.id ?? null, date, w, other ? place : "", reason)
                      : onSaveMeeting(meeting?.id ?? null, date, w, other ? place : "", other && notify)}
              >
                {ask ? "إرسال للاعتماد" : target.kind === "new" ? "إضافة" : "حفظ"}
              </Button>
            )}
          </span>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {askDel ? reasonBox : <>
        {request && (
          <div className="rounded-[12px] bg-warning-bg text-[#8f5a00] p-3 text-[14px] flex gap-2">
            <Icon name="clock" size={18} className="flex-none mt-0.5" />
            على هذا اللقاء طلب {request.action === "delete" ? "حذف" : "تغيير تاريخ"} بانتظار الاعتماد، فلا يتغيّر تاريخه حتى يُبتّ فيه. الوقت والمكان يُحفظان مباشرة.
          </div>
        )}
        {!isTpl && (
          <Field label="التاريخ" hint={date ? dayName(date) : undefined}>
            <Input type="date" value={date} onChange={(ev) => setDate(ev.target.value)} disabled={!!request} />
          </Field>
        )}
        {ask && reasonBox}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="يبدأ اللقاء">
            <Select value={s} onChange={(ev) => setS(Number(ev.target.value))}>
              {TIME_OPTS.map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}
            </Select>
          </Field>
          <Field label="ينتهي اللقاء">
            <Select value={e} onChange={(ev) => setE(Number(ev.target.value))}>
              {END_OPTS.map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}
            </Select>
          </Field>
        </div>
        <div className="rounded-[12px] bg-page p-3 flex justify-between text-[14px]">
          <span className="text-muted">مدة اللقاء</span>
          <b className={len > 0 ? "" : "text-danger"}>{len > 0 ? durTxt(len) : "وقت النهاية قبل البداية"}</b>
        </div>
        <Group label="وقت الإعداد قبل اللقاء" hint="للفريق فقط: تجهيز المكان واستلام الاحتياجات.">
          <div className="flex flex-wrap gap-2">
            {PREPS.map((v) => <Pill key={v} on={p === v} onClick={() => setP(v)}>{v ? durTxt(v) : "بدون"}</Pill>)}
          </div>
        </Group>
        <Group label="وقت الإغلاق بعد اللقاء" hint="للفريق فقط: الترتيب، والتسليم، واجتماع قصير.">
          <div className="flex flex-wrap gap-2">
            {CLOSES.map((v) => <Pill key={v} on={c === v} onClick={() => setC(v)}>{v ? durTxt(v) : "بدون"}</Pill>)}
          </div>
        </Group>
        {len > 0 && len < progLen && (
          <div className="rounded-[12px] bg-warning-bg text-[#8f5a00] p-3 text-[14px] flex gap-2">
            <Icon name="warning" size={18} />
            البرنامج الحالي {durTxt(progLen)}، أطول من الوقت الجديد. ستحتاج لاختصار فقرات بعد الحفظ.
          </div>
        )}
        {isTpl ? (
          <Field label="مقر اللقاءات" hint="المكان المعتاد. أي لقاء في مكان آخر يُحدَّد في اللقاء نفسه.">
            <Input value={place} onChange={(ev) => setPlace(ev.target.value)} placeholder="مثال: مدرسة المقر" maxLength={200} />
          </Field>
        ) : (
          <>
            <Group label="المكان">
              <div className="flex flex-wrap gap-2">
                <Pill on={!other} onClick={() => setOther(false)}>{schedule.base_place ?? "مقر اللقاءات"}</Pill>
                <Pill on={other} onClick={() => setOther(true)}>مكان آخر</Pill>
              </div>
            </Group>
            {other && (
              <div className="rounded-[12px] bg-blue-tint p-3 flex flex-col gap-3">
                <Field label="المكان">
                  <Input value={place} onChange={(ev) => setPlace(ev.target.value)} placeholder="الاسم أو رابط الخريطة" maxLength={300} />
                </Field>
                <label className="flex items-center gap-2 text-[14px] cursor-pointer">
                  <input type="checkbox" checked={notify} onChange={(ev) => setNotify(ev.target.checked)} className="w-5 h-5" />
                  أنشئ مهمة فحص الموقع للجنة اللوجستية
                </label>
              </div>
            )}
          </>
        )}
        </>}
      </div>
    </Modal>
  );
}

function SendDialog({ version, blocked, pending, onClose, onSend }: {
  version: number; blocked: boolean; pending: boolean; onClose: () => void; onSend: (to: string[], note: string) => void;
}) {
  const [to, setTo] = useState<string[]>(["members", "stage_leader"]);
  const [note, setNote] = useState("");
  const tog = (k: string) => setTo((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));
  return (
    <Modal
      open
      onClose={onClose}
      title="إرسال الجدول"
      subtitle={`النسخة ${version}`}
      icon="send"
      footer={
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={blocked || to.length === 0 || pending} onClick={() => onSend(to, note)}>
            <Icon name="send" size={16} />
            إرسال
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="m-0 text-[14px] text-muted">
          يصل الجدول (اللقاءات وبرنامج كل لقاء، ووقت الإعداد والإغلاق) إشعاراً في المنظومة لمن تختار.
          {version > 1 ? " يصلهم بعنوان «تحديث الجدول»." : ""} الإرسال عبر واتساب يأتي في مرحلة لاحقة.
        </p>
        {blocked && (
          <div className="rounded-[12px] bg-danger-bg text-danger p-3 text-[14px] flex gap-2">
            <Icon name="warning" size={18} />
            في الجدول لقاء برنامجه أطول من وقته. صحّحه قبل الإرسال.
          </div>
        )}
        <Group label="إلى">
          <div className="flex flex-wrap gap-2">
            {SEND_TO.map((x) => <Pill key={x.key} on={to.includes(x.key)} onClick={() => tog(x.key)}>{x.label}</Pill>)}
          </div>
        </Group>
        <Field label="ملاحظة (اختياري)">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: خططوا لجانكم على هذا الجدول" maxLength={500} />
        </Field>
      </div>
    </Modal>
  );
}

function ExportDialog({ open, onClose, projectId, meetings, current }: {
  open: boolean; onClose: () => void; projectId: string; meetings: Meeting[]; current: string | null;
}) {
  const [v, setV] = useState<"team" | "public">("team");
  const [m, setM] = useState<string>(current ?? "");
  const href = `/projects/${projectId}/schedule/print?v=${v}${m ? `&m=${m}` : ""}`;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="تصدير الجدول"
      icon="export"
      footer={
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Link href={href} className={buttonClass("primary")}>
            <Icon name="export" size={16} />
            فتح نسخة التصدير
          </Link>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Group label="النسخة">
          <div className="flex flex-wrap gap-2">
            <Pill on={v === "team"} onClick={() => setV("team")}>نسخة الفريق</Pill>
            <Pill on={v === "public"} onClick={() => setV("public")}>نسخة المشاركين وأولياء الأمور</Pill>
          </div>
        </Group>
        <Field label="ماذا تصدّر">
          <Select value={m} onChange={(e) => setM(e.target.value)}>
            <option value="">الجدول كاملاً</option>
            {meetings.map((x, k) => <option key={x.id} value={x.id}>برنامج اللقاء {k + 1}</option>)}
          </Select>
        </Field>
        <Caption>نسخة المشاركين تُظهر البرنامج الرئيسي فقط، بلا وقت الإعداد والإغلاق. في صفحة التصدير اضغط «تصدير PDF» واحفظه.</Caption>
      </div>
    </Modal>
  );
}
