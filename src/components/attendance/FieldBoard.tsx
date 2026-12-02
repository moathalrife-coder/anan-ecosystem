"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { Modal } from "@/components/ui/Modal";
import { Section, Surface } from "@/components/ui/Section";
import { Field, FormError, Input, Select, Textarea } from "@/components/settings/form";
import { formatDate } from "@/lib/format";
import { fmtTime, dayName } from "@/lib/schedule";
import { committeeOf, type Committee } from "@/lib/team";
import { healthShort, hasHealth } from "@/lib/participants";
import {
  ATT, ATT_KEYS, clockStore, nowNext, onlineStore, queueStore, rate, timeline,
  type AttState, type FieldGroup, type FieldKid, type FieldMeeting, type FieldNote, type FieldSegment, type FieldTask, type Marks,
} from "@/lib/attendance";
import { addNote, confirmTask, deleteNote, finishMeeting, markAttendance, reopenMeeting } from "@/app/(app)/projects/[id]/attendance/actions";
import { EmptyState } from "@/components/ui/EmptyState";

type Props = {
  projectId: string;
  projectName: string;
  meetings: FieldMeeting[];
  segments: FieldSegment[];
  groups: FieldGroup[];
  kids: FieldKid[];
  att: Record<string, Record<string, AttState>>;
  notes: FieldNote[];
  tasks: FieldTask[];
  userId: string;
  canManage: boolean;
  canReopen: boolean;
  active: boolean;
  today: string;
  nowMin: number;
  initialMeeting: string | null;
};

const NONE = "__none";

export function FieldBoard(p: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [mid, setMid] = useState<string | null>(p.initialMeeting);
  const m = p.meetings.find((x) => x.id === mid) ?? null;

  // المجموعات التي فيها مشاركون أراهم، ومجموعتي أولاً
  const groupTabs = useMemo(() => {
    const tabs = p.groups.filter((g) => p.kids.some((k) => k.group_id === g.id))
      .sort((a, b) => Number(b.supervisor_id === p.userId) - Number(a.supervisor_id === p.userId));
    const loose = p.kids.some((k) => !k.group_id);
    return [...tabs.map((g) => ({ id: g.id, name: g.name, mine: g.supervisor_id === p.userId })), ...(loose ? [{ id: NONE, name: "بلا مجموعة", mine: false }] : [])];
  }, [p.groups, p.kids, p.userId]);
  const [gid, setGid] = useState<string | null>(groupTabs[0]?.id ?? null);
  const kids = p.kids.filter((k) => (gid === NONE ? !k.group_id : k.group_id === gid));
  const gName = groupTabs.find((g) => g.id === gid)?.name ?? "";

  // الحضور: ما في الخادم، ثم ما حُفظ في هذه الجلسة، ثم ما ينتظر الإرسال
  const queue = useSyncExternalStore(queueStore.subscribe, queueStore.get, queueStore.server);
  const online = useSyncExternalStore(onlineStore.subscribe, onlineStore.get, onlineStore.server);
  const minute = useSyncExternalStore(clockStore.subscribe, clockStore.get, () => -1);
  const [saved, setSaved] = useState<Record<string, Marks>>({});
  const ids = useMemo(() => new Set(p.meetings.map((x) => x.id)), [p.meetings]);
  const mark = (meeting: string, kid: string): AttState | null => {
    const q = queue[meeting]?.[kid];
    if (q !== undefined) return q;
    const s = saved[meeting]?.[kid];
    if (s !== undefined) return s;
    return p.att[meeting]?.[kid] ?? null;
  };
  const queued = Object.entries(queue).filter(([k]) => ids.has(k)).reduce((n, [, q]) => n + Object.keys(q).length, 0);

  const inflight = useRef(new Set<string>());
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = async (meeting: string) => {
    const q = queueStore.get()[meeting];
    if (!q || inflight.current.has(meeting)) return;
    inflight.current.add(meeting);
    try {
      const r = await markAttendance(p.projectId, meeting, q);
      const cur = { ...(queueStore.get()[meeting] ?? {}) };
      for (const k of Object.keys(q)) if (cur[k] === q[k]) delete cur[k];
      queueStore.set(meeting, cur);
      if (r.ok) setSaved((s) => ({ ...s, [meeting]: { ...s[meeting], ...q } }));
      else setError(r.error);
    } catch {
      // انقطع الاتصال: يبقى على الجهاز ونعيد المحاولة
      if (retry.current) clearTimeout(retry.current);
      retry.current = setTimeout(() => { for (const k of Object.keys(queueStore.get())) if (ids.has(k)) void flush(k); }, 15_000);
    } finally {
      inflight.current.delete(meeting);
    }
  };
  useEffect(() => {
    if (!online) return;
    for (const k of Object.keys(queue)) if (ids.has(k)) void flush(k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, queue, ids]);
  useEffect(() => () => { if (retry.current) clearTimeout(retry.current); }, []);

  const set = (changes: Marks) => {
    if (!m) return;
    setError(null);
    queueStore.set(m.id, { ...(queueStore.get()[m.id] ?? {}), ...changes });
  };

  const isToday = m?.meeting_date === p.today;
  const future = !!m && m.meeting_date > p.today;
  const canMark = !!m && p.active && !future && (!m.held_at || p.canManage);
  const rows = m ? timeline(m, p.segments) : [];
  const nowMin = minute < 0 ? p.nowMin : (() => { const d = new Date(minute * 60_000); return (d.getUTCHours() * 60 + d.getUTCMinutes() + 180) % 1440; })();
  const { now, next } = isToday ? nowNext(rows, nowMin) : { now: null, next: null };

  const counts = { present: 0, absent: 0, late: 0, none: 0 };
  for (const k of kids) counts[mark(m?.id ?? "", k.id) ?? "none"]++;
  const allLeft = m ? p.kids.filter((k) => !mark(m.id, k.id)).length : 0;

  // الحوارات
  const [kidDlg, setKidDlg] = useState<string | null>(null);
  const [pick, setPick] = useState(false);
  const [find, setFind] = useState("");
  const [reopen, setReopen] = useState(false);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      after?.();
      router.refresh();
    });

  if (p.meetings.length === 0) {
    return (
      <Section order={0} title="الحضور" lead="شاشة المشرف في اللقاء: حضور مجموعته، وما يجري الآن، ومهامه.">
        <Surface className="py-5"><EmptyState title="الجدول ما فيه لقاءات بعد.">تُضاف اللقاءات من «الجدول»، وبعدها يبدأ التحضير من هنا.</EmptyState></Surface>
      </Section>
    );
  }

  const status = queued > 0
    ? (online ? { icon: "hourglass" as const, text: "يحفظ التعديلات…" } : { icon: "warning" as const, text: `بلا اتصال · ${queued === 1 ? "تعديل واحد محفوظ" : queued === 2 ? "تعديلان محفوظان" : `${queued} تعديلات محفوظة`} على الجهاز` })
    : !online ? { icon: "warning" as const, text: "بلا اتصال · التعديلات تُحفظ على الجهاز" } : null;

  return (
    <div className="flex flex-col gap-6">
      {/* اللقاء والآن والتالي */}
      <section className="motion-rise rounded-[24px] bg-navy text-white p-4 sm:p-5 flex flex-col gap-4" style={{ "--i": 0 } as React.CSSProperties}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[14px] text-on-navy">{isToday ? "اليوم" : future ? "لقاء قادم" : "لقاء سابق"} · {p.projectName}</span>
            <h1 className="m-0 font-display text-[24px] leading-9 font-semibold">
              {m ? `اللقاء ${m.n} · ${dayName(m.meeting_date)} ${formatDate(m.meeting_date)}` : "اختر لقاءً"}
            </h1>
            {m && <span className="text-[14px] text-on-navy">{fmtTime(m.start_min)} – {fmtTime(m.end_min)}{m.place ? ` · ${m.place}` : ""}</span>}
          </div>
          <label className="flex flex-col gap-1 text-[13px] text-on-navy min-w-[180px]">
            اللقاء
            <select value={mid ?? ""} onChange={(e) => { setMid(e.target.value); setError(null); }}
              className="min-h-11 rounded-[12px] px-2 bg-white/10 border border-white/25 text-white font-[inherit] text-[15px]">
              {p.meetings.map((x) => (
                <option key={x.id} value={x.id} className="text-navy">اللقاء {x.n} · {formatDate(x.meeting_date)}{x.held_at ? " · منتهٍ" : x.meeting_date === p.today ? " · اليوم" : ""}</option>
              ))}
            </select>
          </label>
        </div>
        {status && (
          <span role="status" className="self-start inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[14px]">
            <Icon name={status.icon} size={16} />{status.text}
          </span>
        )}
        {isToday && rows.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[["الآن", now], ["التالي", next]].map(([l, r]) => {
              const row = r as (typeof rows)[number] | null;
              return (
                <div key={l as string} className={`rounded-[16px] p-3 flex items-center gap-3 ${l === "الآن" ? "bg-orange text-on-accent" : "bg-white/10"}`}>
                  <span className="w-11 h-11 rounded-[12px] bg-white/15 inline-flex items-center justify-center flex-none">
                    <Icon name={l === "الآن" ? "clock" : "forward"} size={24} />
                  </span>
                  <span className="flex flex-col min-w-0">
                    <span className="text-[13px] opacity-85">{l as string}</span>
                    <span className="text-[17px] font-semibold break-words">{row ? row.title : l === "الآن" ? (nowMin < (rows[0]?.from ?? 0) ? "لم يبدأ البرنامج" : "انتهى البرنامج") : "لا شيء بعدها"}</span>
                    {row && <span className="text-[13px] opacity-85">{fmtTime(row.from)} – {fmtTime(row.to)}</span>}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* إجراءات سريعة */}
      <div className="motion-rise grid grid-cols-2 lg:grid-cols-4 gap-2" style={{ "--i": 1 } as React.CSSProperties}>
        {p.kids.length > 0 && (
          <button type="button" onClick={() => setPick(true)} className={quick}>
            <span className={quickIcon}><Icon name="edit" size={24} /></span>ملاحظة على مشارك
          </button>
        )}
        <Link href={`/projects/${p.projectId}/budget?upload=1`} className={quick}><span className={quickIcon}><Icon name="camera" size={24} /></span>تصوير فاتورة</Link>
        <Link href={`/projects/${p.projectId}/tasks`} className={quick}><span className={quickIcon}><Icon name="task" size={24} /></span>المهام</Link>
        <Link href={`/projects/${p.projectId}/schedule`} className={quick}><span className={quickIcon}><Icon name="calendar" size={24} /></span>الجدول كاملاً</Link>
      </div>

      <FormError error={!kidDlg && !reopen ? error : null} />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-6 items-start">
        {/* الحضور */}
        <Section order={2} title={gName ? `حضور ${gName}` : "الحضور"}
          lead={future ? "يُسجَّل الحضور يوم اللقاء." : m?.held_at ? `انتهى اللقاء${p.canManage ? "، والتعديل لقائد المشروع." : "."}` : "اضغط الحالة لكل مشارك. الضغط مرة أخرى يلغيها."}
          action={canMark && counts.none > 0 ? (
            <Button variant="ghost" onClick={() => set(Object.fromEntries(kids.filter((k) => !mark(m!.id, k.id)).map((k) => [k.id, "present" as const])))}>
              <Icon name="check" size={18} />{counts.none === kids.length ? "الكل حاضر" : "الباقون حاضرون"}
            </Button>
          ) : undefined}>
          {groupTabs.length > 1 && (
            <div className="flex gap-2 overflow-x-auto [&>button]:flex-none [&>button]:whitespace-nowrap">
              {groupTabs.map((g) => <Pill key={g.id} on={gid === g.id} onClick={() => setGid(g.id)}>{g.name}{g.mine ? " (مجموعتي)" : ""}</Pill>)}
            </div>
          )}
          {kids.length === 0 ? (
            <Surface className="py-6 text-center text-[15px] text-muted">
              {p.kids.length === 0 ? "لا مشاركين ضمن نطاقك. يرى المشرف مشاركي مجموعته بعد توزيع المجموعات." : "لا مشاركين في هذه المجموعة."}
            </Surface>
          ) : (
            <Surface className="py-2">
              {!future && (
                <div className="flex flex-wrap gap-2 py-2">
                  <Badge tone="success">حاضر {counts.present}</Badge>
                  <Badge tone="danger">غائب {counts.absent}</Badge>
                  <Badge tone="warning">متأخر {counts.late}</Badge>
                  <Badge tone="neutral">لم يُسجَّل {counts.none}</Badge>
                </div>
              )}
              <ul className="m-0 p-0 list-none flex flex-col">
                {kids.map((k, i) => {
                  const s = m ? mark(m.id, k.id) : null;
                  const n = p.notes.filter((x) => x.participant_id === k.id).length;
                  return (
                    <li key={k.id} className="border-t border-line first:border-t-0 py-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                      <button type="button" onClick={() => setKidDlg(k.id)}
                        className="flex-1 min-w-[180px] min-h-11 flex items-center gap-3 text-start bg-transparent cursor-pointer text-navy rounded-[12px] hover:bg-soft px-1">
                        <span className="w-9 h-9 rounded-full bg-blue-tint text-blue font-semibold inline-flex items-center justify-center flex-none text-[14px]">{i + 1}</span>
                        <span className="flex flex-col min-w-0">
                          <span className="text-[16px] font-semibold break-words">{k.name}</span>
                          {(hasHealth(k.health) || n > 0) && (
                            <span className="flex flex-wrap gap-x-3 text-[13px]">
                              {hasHealth(k.health) && <span className="inline-flex items-center gap-1 text-danger"><Icon name="warning" size={14} />{healthShort(k.health)}</span>}
                              {n > 0 && <span className="inline-flex items-center gap-1 text-muted"><Icon name="chat" size={14} />{n === 1 ? "ملاحظة" : n === 2 ? "ملاحظتان" : `${n} ملاحظات`}</span>}
                            </span>
                          )}
                        </span>
                      </button>
                      {canMark ? (
                        <div role="group" aria-label={`حضور ${k.name}`} className="grid grid-cols-3 gap-1.5 w-full sm:w-auto">
                          {ATT_KEYS.map((a) => (
                            <button key={a} type="button" aria-pressed={s === a} onClick={() => set({ [k.id]: s === a ? null : a })}
                              className={`min-h-11 min-w-[72px] px-3 rounded-[12px] border text-[15px] font-semibold cursor-pointer ${s === a ? ATT[a].on : "bg-surface text-muted border-line"}`}>
                              {ATT[a].label}
                            </button>
                          ))}
                        </div>
                      ) : s ? <Badge tone={ATT[s].tone}>{ATT[s].label}</Badge> : null}
                    </li>
                  );
                })}
              </ul>
            </Surface>
          )}
          {m && p.canManage && !future && (
            <Surface className="py-3 flex flex-wrap items-center gap-3">
              {m.held_at ? (
                <>
                  <span className="flex-1 min-w-[200px] text-[15px] flex items-center gap-2"><Icon name="success" size={20} className="text-success" />انتهى اللقاء وسُجل حضوره.</span>
                  {p.canReopen && <Button variant="link" onClick={() => setReopen(true)}>إعادة فتح اللقاء</Button>}
                </>
              ) : (
                <>
                  <span className="flex-1 min-w-[200px] text-[15px] text-muted">
                    {allLeft > 0 ? `بقي ${allLeft} بلا تسجيل في كل المجموعات.` : "سُجل حضور الجميع. أنهِ اللقاء ليُحسب منفذاً."}
                  </span>
                  <Button disabled={pending || allLeft > 0 || queued > 0} onClick={() => run(() => finishMeeting(p.projectId, m.id))}>
                    <Icon name="check" size={18} />إنهاء اللقاء
                  </Button>
                </>
              )}
            </Surface>
          )}
        </Section>

        <div className="flex flex-col gap-6">
          {/* مهام اللقاء بمراحلها، ومهامي الأخرى */}
          <MeetingTasks
            key={m?.id ?? "none"}
            meeting={m}
            tasks={p.tasks}
            projectId={p.projectId}
            userId={p.userId}
            canManage={p.canReopen}
            active={p.active}
            today={p.today}
            pending={pending}
            onConfirm={(id) => run(() => confirmTask(p.projectId, id))}
          />

          {/* برنامج اللقاء */}
          {m && (
            <Section order={5} title="برنامج اللقاء">
              <Surface className="py-2">
                {rows.length === 0 ? <p className="m-0 py-4 text-center text-[15px] text-muted">لا برنامج لهذا اللقاء بعد.</p> : (
                  <ol className="m-0 p-0 list-none flex flex-col gap-1">
                    {rows.map((r) => {
                      const cur = now?.id === r.id;
                      const past = isToday && r.to <= nowMin;
                      return (
                        <li key={r.id} className={`flex items-center gap-3 min-h-10 rounded-[12px] px-2 ${cur ? "bg-warning-bg font-semibold" : ""}`}>
                          <span className="text-[13px] text-muted w-[72px] flex-none">{fmtTime(r.from)}</span>
                          <span className={`w-2.5 h-2.5 rounded-full flex-none ${cur ? "bg-orange" : past ? "bg-success" : "bg-line"}`} />
                          <span className={`text-[15px] break-words min-w-0 ${past ? "text-muted line-through" : ""}`}>{r.title}</span>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </Surface>
            </Section>
          )}
        </div>
      </div>

      {/* سجل الحضور لقيادة المشروع */}
      {p.canManage && p.kids.length > 0 && <History {...p} mark={mark} onKid={setKidDlg} />}

      {pick && (
        <Modal open onClose={() => setPick(false)} title="ملاحظة على مشارك" subtitle="اختر المشارك" icon="edit">
          <div className="p-4 flex flex-col gap-1 overflow-y-auto">
            {p.kids.length > 8 && (
              <Input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="ابحث بالاسم" aria-label="ابحث بالاسم" className="mb-2" />
            )}
            {kids.concat(p.kids.filter((k) => !kids.includes(k))).filter((k) => !find.trim() || k.name.includes(find.trim())).map((k) => (
              <button key={k.id} type="button" onClick={() => { setPick(false); setKidDlg(k.id); }}
                className="min-h-11 px-2 rounded-[12px] text-start bg-transparent hover:bg-soft cursor-pointer text-navy text-[15px] border-0">
                {k.name}<span className="text-muted text-[13px]"> · {p.groups.find((g) => g.id === k.group_id)?.name ?? "بلا مجموعة"}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {kidDlg && (() => {
        const k = p.kids.find((x) => x.id === kidDlg);
        return k ? <KidDialog kid={k} {...p} meeting={m} pending={pending} error={error}
          onClose={() => { setKidDlg(null); setError(null); }} run={run} /> : null;
      })()}
      {reopen && m && <ReopenDialog pending={pending} error={error} onClose={() => { setReopen(false); setError(null); }}
        onSave={(r) => run(() => reopenMeeting(p.projectId, m.id, r), () => setReopen(false))} />}
    </div>
  );
}

const quick = "min-h-[72px] rounded-[16px] bg-surface shadow-[var(--shadow-card)] px-3 flex items-center gap-3 text-[15px] font-semibold text-navy no-underline cursor-pointer border-0 text-start";
const quickIcon = "w-11 h-11 rounded-[12px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none";

function History(p: Props & { mark: (m: string, k: string) => AttState | null; onKid: (id: string) => void }) {
  const past = p.meetings.filter((m) => m.meeting_date <= p.today);
  const absences = p.kids
    .map((k) => ({ k, n: past.filter((m) => p.mark(m.id, k.id) === "absent").length }))
    .filter((x) => x.n >= 2).sort((a, b) => b.n - a.n);
  if (past.length === 0) return null;
  return (
    <Section order={5} title="سجل الحضور" lead="نسبة الحضور في كل لقاء، ومن تكرر غيابه للتواصل مع ولي أمره.">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <Surface className="py-1">
          <ul className="m-0 p-0 list-none flex flex-col">
            {past.map((m) => {
              const r = rate(p.kids.map((k) => p.mark(m.id, k.id)));
              return (
                <li key={m.id} className="border-t border-line first:border-t-0 min-h-14 py-2 flex items-center gap-3">
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="text-[15px] font-semibold">اللقاء {m.n}</span>
                    <span className="text-[13px] text-muted">{dayName(m.meeting_date)} {formatDate(m.meeting_date)}</span>
                  </span>
                  <span className="text-[15px] font-semibold w-14 text-center">{r === null ? "—" : `${r}%`}</span>
                  <Badge tone={m.held_at ? "success" : "warning"}>{m.held_at ? "منفذ" : "لم يُنهَ"}</Badge>
                </li>
              );
            })}
          </ul>
        </Surface>
        <Surface className="py-1">
          <h3 className="m-0 py-2 font-display text-[16px] font-semibold flex items-center gap-2"><Icon name="warning" size={20} className="text-orange" />تكرر غيابهم</h3>
          {absences.length === 0 ? <p className="m-0 pb-3 text-[14px] text-muted">لا أحد غاب لقاءين أو أكثر.</p> : (
            <ul className="m-0 p-0 list-none flex flex-col">
              {absences.map(({ k, n }) => (
                <li key={k.id} className="border-t border-line">
                  <button type="button" onClick={() => p.onKid(k.id)} className="w-full min-h-11 flex items-center gap-3 text-start bg-transparent cursor-pointer text-navy rounded-[12px] hover:bg-soft px-1 border-0">
                    <span className="flex-1 text-[15px]">{k.name}</span>
                    <Badge tone="danger">غاب {n === 2 ? "لقاءين" : `${n} لقاءات`}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Surface>
      </div>
    </Section>
  );
}

function KidDialog({ kid, groups, notes, meetings, meeting, projectId, canManage, active, today, pending, error, onClose, run }: Props & {
  kid: FieldKid; meeting: FieldMeeting | null; pending: boolean; error: string | null; onClose: () => void;
  run: (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => void;
}) {
  const [body, setBody] = useState("");
  const mine = notes.filter((n) => n.participant_id === kid.id);
  const h = kid.health;
  const g = groups.find((x) => x.id === kid.group_id);
  return (
    <Modal open onClose={onClose} title={kid.name} subtitle={[g?.name ?? "بلا مجموعة", kid.age ? `${kid.age} سنوات` : null].filter(Boolean).join(" · ")} icon="user"
      footer={active ? (
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={onClose}>إغلاق</Button>
          <Button disabled={pending || body.trim().length < 2}
            onClick={() => run(() => addNote(projectId, kid.id, meeting && meeting.meeting_date <= today ? meeting.id : null, body), () => setBody(""))}>
            <Icon name="check" size={18} />حفظ الملاحظة
          </Button>
        </div>
      ) : undefined}>
      <div className="p-4 flex flex-col gap-4 overflow-y-auto">
        {(hasHealth(h) || h?.emergency || kid.diet) && (
          <div className="rounded-[12px] bg-danger-bg text-danger p-3 flex flex-col gap-1 text-[15px]">
            {h?.condition && <span><b>الحالة:</b> {h.condition}</span>}
            {h?.allergy && <span><b>حساسية:</b> {h.allergy}</span>}
            {h?.meds && <span><b>الدواء:</b> {h.meds}</span>}
            {h?.emergency && <span><b>للطوارئ:</b> {h.emergency}</span>}
            {kid.diet && <span><b>الغذاء:</b> {kid.diet}</span>}
          </div>
        )}
        <div className="flex flex-col gap-2">
          <span className="text-[14px] font-semibold">الملاحظات</span>
          {mine.length === 0 ? <p className="m-0 text-[14px] text-muted">لا ملاحظات بعد.</p> : (
            <ul className="m-0 p-0 list-none flex flex-col">
              {mine.map((n) => (
                <li key={n.id} className="border-t border-line first:border-t-0 py-2 flex items-start gap-2">
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="text-[15px] break-words whitespace-pre-line">{n.body}</span>
                    <span className="text-[13px] text-muted">
                      {[n.by, formatDate(n.at.slice(0, 10)), n.meeting_id ? `اللقاء ${meetings.find((x) => x.id === n.meeting_id)?.n ?? ""}` : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {(n.mine || canManage) && (
                    <button type="button" aria-label="حذف الملاحظة" disabled={pending} onClick={() => run(() => deleteNote(projectId, n.id))}
                      className="w-10 h-10 rounded-[12px] inline-flex items-center justify-center bg-transparent border-0 text-muted hover:bg-soft cursor-pointer flex-none">
                      <Icon name="trash" size={18} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        {active && (
          <Field label="ملاحظة جديدة" hint="تراها قيادة المشروع ومشرف المجموعة فقط.">
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={500} placeholder="مثال: متميز في الفعالية، أو احتاج متابعة في الصلاة" />
          </Field>
        )}
        <FormError error={error} />
      </div>
    </Modal>
  );
}

function ReopenDialog({ pending, error, onClose, onSave }: { pending: boolean; error: string | null; onClose: () => void; onSave: (r: string) => void }) {
  const [r, setR] = useState("");
  return (
    <Modal open onClose={onClose} title="إعادة فتح اللقاء" icon="edit"
      footer={<div className="flex gap-2 justify-end"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={pending || r.trim().length < 3} onClick={() => onSave(r)}>إعادة الفتح</Button></div>}>
      <div className="p-4 flex flex-col gap-3">
        <p className="m-0 text-[14px] text-muted">يُسجل السبب في سجل التدقيق، ويعود الحضور قابلاً للتعديل.</p>
        <Field label="السبب"><Select value={r} onChange={(e) => setR(e.target.value)}>
          <option value="">اختر</option><option>تصحيح حضور مشارك</option><option>مشارك سُجل في مجموعة خطأ</option><option>أخرى</option>
        </Select></Field>
        <FormError error={error} />
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- مهام اللقاء */

const STAGE_TABS = [
  { key: "prep", label: "قبل اللقاء", empty: "لا مهام إعداد لهذا اللقاء." },
  { key: "execution", label: "أثناء اللقاء", empty: "لا مهام تنفيذ لهذا اللقاء." },
  { key: "closing", label: "بعد اللقاء", empty: "لا مهام إغلاق لهذا اللقاء." },
] as const;
type StageKey = (typeof STAGE_TABS)[number]["key"];
const untag = (t: string) => t.replace(/ · لقاء \d+\/\d+$/, "");
const isOpen = (s: string) => s === "open" || s === "returned";

function MeetingTasks({ meeting: m, tasks, projectId, userId, canManage, active, today, pending, onConfirm }: {
  meeting: FieldMeeting | null;
  tasks: FieldTask[];
  projectId: string;
  userId: string;
  canManage: boolean;
  active: boolean;
  today: string;
  pending: boolean;
  onConfirm: (id: string) => void;
}) {
  // إعداد المشروع يظهر مع اللقاء الأول
  const of = m
    ? tasks.filter((t) => t.stage && t.stage !== "planning" && (t.meeting_id === m.id || (m.n === 1 && !t.meeting_id && t.stage === "prep")))
    : [];
  const hasOthers = of.some((t) => t.assignee_id !== userId);
  const hasMine = of.some((t) => t.assignee_id === userId);
  const [all, setAll] = useState(!hasMine && canManage);
  const list = all ? of : of.filter((t) => t.assignee_id === userId);
  const openIn = (k: StageKey) => list.filter((t) => t.stage === k && isOpen(t.status)).length;
  const defaultTab: StageKey = !m ? "execution" : m.meeting_date > today ? "prep" : m.meeting_date < today || m.held_at ? "closing" : "execution";
  const [tab, setTab] = useState<StageKey>(defaultTab);
  const rows = list.filter((t) => t.stage === tab)
    .sort((a, b) => Number(!isOpen(a.status)) - Number(!isOpen(b.status)) || (a.due_on ?? "").localeCompare(b.due_on ?? ""));
  const others = tasks.filter((t) => !t.meeting_id && (t.stage !== "prep" || m?.n !== 1) && t.assignee_id === userId && isOpen(t.status));
  const label = STAGE_TABS.find((x) => x.key === tab)!;

  return (
    <>
      {m && (
        <Section
          order={3}
          title="مهام اللقاء"
          lead={of.length ? "ما على اللجان قبل اللقاء وأثناءه وبعده." : undefined}
          action={hasOthers && (hasMine || canManage) ? (
            <div className="flex gap-2">
              <Pill on={!all} onClick={() => setAll(false)}>مهامي</Pill>
              <Pill on={all} onClick={() => setAll(true)}>كل اللجان</Pill>
            </div>
          ) : undefined}
        >
          <Surface className="py-3 flex flex-col gap-2">
            <div role="tablist" aria-label="مراحل المهام" className="grid grid-cols-3 gap-1 p-1 rounded-[12px] bg-soft">
              {STAGE_TABS.map((x) => {
                const n = openIn(x.key);
                const on = tab === x.key;
                return (
                  <button
                    key={x.key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setTab(x.key)}
                    className={`min-h-10 px-1 rounded-[12px] text-[13.5px] font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5 ${on ? "bg-surface text-navy shadow-[var(--shadow-card)]" : "text-muted"}`}
                  >
                    {x.label}
                    {n > 0 && <span className={`min-w-5 h-5 px-1 rounded-full text-[12px] inline-flex items-center justify-center ${on ? "bg-blue text-white" : "bg-line text-navy"}`}>{n}</span>}
                  </button>
                );
              })}
            </div>
            {rows.length === 0 ? (
              <p className="m-0 py-4 text-center text-[15px] text-muted">{of.length === 0 ? "لا مهام لهذا اللقاء. تتولد من قوالب اللجان بعد اعتماد الفريق." : label.empty}</p>
            ) : (
              <ul className="m-0 p-0 list-none flex flex-col">
                {rows.map((t) => {
                  const open = isOpen(t.status);
                  const late = open && !!t.due_on && t.due_on < today;
                  const can = open && active && t.quick && (t.assignee_id === userId || canManage);
                  const sub = [
                    t.committee ? committeeOf(t.committee as Committee) : "قيادة المشروع",
                    !t.meeting_id ? "إعداد المشروع" : null,
                    all && t.assignee ? t.assignee : null,
                    open && tab === "prep" && t.due_on ? (late ? `متأخرة · ${formatDate(t.due_on)}` : formatDate(t.due_on)) : null,
                  ].filter(Boolean).join(" · ");
                  return (
                    <li key={t.id} className="border-t border-line first:border-t-0 flex items-center gap-2 min-h-14">
                      {can ? (
                        <button
                          type="button"
                          aria-label={`تم: ${untag(t.title)}`}
                          disabled={pending}
                          onClick={() => onConfirm(t.id)}
                          className="w-10 h-10 flex-none rounded-full border-2 border-line-strong bg-surface inline-flex items-center justify-center text-transparent hover:text-blue hover:border-blue cursor-pointer disabled:opacity-50"
                        >
                          <Icon name="check" size={18} />
                        </button>
                      ) : (
                        <span aria-hidden className={`w-10 h-10 flex-none rounded-full inline-flex items-center justify-center ${open ? "bg-blue-tint text-blue" : "bg-success-bg text-success"}`}>
                          <Icon name={open ? "task" : "check"} size={18} />
                        </span>
                      )}
                      <Link href={`/projects/${projectId}/tasks?t=${t.id}`} className="flex-1 min-w-0 py-2 px-1 flex items-center gap-2 text-navy no-underline rounded-[12px] hover:bg-soft">
                        <span className="flex-1 min-w-0 flex flex-col">
                          <span className={`text-[15px] font-semibold break-words ${open ? "" : "text-muted line-through decoration-1"}`}>{untag(t.title)}</span>
                          <span className={`text-[13px] ${late ? "text-danger" : "text-muted"}`}>{sub}</span>
                        </span>
                        {t.status === "returned" && <Badge tone="warning">معادة</Badge>}
                        {t.status === "review" && <Badge tone="info">بانتظار المراجعة</Badge>}
                        {open && !t.quick && <Badge>سلّم</Badge>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Surface>
        </Section>
      )}

      {others.length > 0 && (
        <Section order={m ? 4 : 3} title="مهامي الأخرى" lead="المفتوحة في هذا المشروع، الأقرب موعداً أولاً.">
          <Surface className="py-1">
            <ul className="m-0 p-0 list-none flex flex-col">
              {others.slice(0, 4).map((t) => {
                const late = !!t.due_on && t.due_on < today;
                return (
                  <li key={t.id} className="border-t border-line first:border-t-0">
                    <Link href={`/projects/${projectId}/tasks?t=${t.id}`} className="min-h-14 py-2 px-1 flex items-center gap-3 text-navy no-underline rounded-[12px] hover:bg-soft">
                      <Icon name="task" size={20} className="text-blue flex-none" />
                      <span className="flex-1 min-w-0 flex flex-col">
                        <span className="text-[15px] font-semibold break-words">{t.title}</span>
                        <span className="text-[13px] text-muted">{[t.committee ? committeeOf(t.committee as Committee) : null, t.due_on ? formatDate(t.due_on) : null].filter(Boolean).join(" · ")}</span>
                      </span>
                      <Badge tone={late ? "danger" : t.status === "returned" ? "warning" : t.due_on === today ? "warning" : "neutral"}>
                        {late ? "متأخرة" : t.status === "returned" ? "معادة" : t.due_on === today ? "اليوم" : "مفتوحة"}
                      </Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {others.length > 4 && (
              <Link href={`/projects/${projectId}/tasks`} className="block py-3 text-center text-[14px] font-semibold">كل مهامي ({others.length})</Link>
            )}
          </Surface>
        </Section>
      )}
    </>
  );
}
