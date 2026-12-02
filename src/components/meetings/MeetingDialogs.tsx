"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Field, FormError, Group, Input, Select, Textarea } from "@/components/settings/form";
import { formatDate } from "@/lib/format";
import { ACTIONS, COMMITTEES, OUTPUTS, OUTPUT_LABEL, committeeOf, type Committee, type Output, type OutputType } from "@/lib/team";
import {
  ATTENDANCE, D_STATE, KINDS, KIND_LABEL, M_STATE, REC_CATEGORIES, decisionState, riyadhISO, riyadhInput, timeOf,
  type Attendance, type MState, type MeetingItem, type MeetingKind, type TeamMeeting,
} from "@/lib/meetings";
import {
  addItem, cancelMeeting, closeMinutes, decisionAction, removeItem, reopenMinutes, saveMeeting, setRecommendation,
} from "@/app/(app)/projects/[id]/meetings/actions";
import type { Ctx } from "./MeetingsBoard";

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3 py-2 border-t border-line first:border-t-0">
    <span className="text-[13px] text-muted flex-none">{k}</span>
    <span className="text-[15px] text-end break-words min-w-0">{v}</span>
  </div>
);

// ---------------------------------------------------------------- اجتماع جديد / تعديل
export function MeetingForm({ c, m, onBack }: { c: Ctx; m: TeamMeeting | null; onBack?: () => void }) {
  const myCommittees = c.canEdit ? c.committees : c.headOf;
  const start = m ? riyadhInput(m.starts_at) : { date: c.today, time: "20:00" };
  const [title, setTitle] = useState(m?.title ?? "");
  const [kind, setKind] = useState<MeetingKind>(m?.kind ?? (c.canEdit ? "prep" : "committee"));
  const [committee, setCommittee] = useState<Committee | null>(m?.committee ?? (c.canEdit ? null : myCommittees[0] ?? null));
  const [program, setProgram] = useState<string>(m?.program_meeting_id ?? "");
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [duration, setDuration] = useState(m?.duration_min ?? 60);
  const [remote, setRemote] = useState(m?.remote ?? false);
  const [place, setPlace] = useState(m?.place ?? "");
  const [agenda, setAgenda] = useState<string[]>(m?.agenda.length ? m.agenda : ["", ""]);
  const [who, setWho] = useState<Set<string>>(() => new Set(m ? m.invitees.map((i) => i.user_id) : []));
  const kinds = KINDS.filter((k) => c.canEdit || k.key === "committee");
  const add = (ids: string[]) => setWho(new Set([...who, ...ids]));
  const toggle = (id: string) => { const n = new Set(who); if (n.has(id)) n.delete(id); else n.add(id); setWho(n); };
  const groups: [string, string[]][] = [
    ...(c.stageLeaderId ? [["قائد المرحلة", [c.stageLeaderId]] as [string, string[]]] : []),
    ["كل مسؤولي اللجان", c.people.filter((p) => p.head).map((p) => p.id)],
    ...c.committees.map((k) => [COMMITTEES.find((x) => x.key === k)!.short, c.people.filter((p) => p.committees.includes(k)).map((p) => p.id)] as [string, string[]]),
    ["كل الفريق", c.people.map((p) => p.id)],
  ];
  const ok = title.trim().length >= 3 && who.size > 0 && !!date && !!time && (kind !== "committee" || !!committee);
  const submit = () => c.run(() => saveMeeting({
    id: m?.id ?? null, project: c.projectId, title, kind, committee: kind === "committee" ? committee : null,
    program: kind === "review" && program ? program : null, startsAt: riyadhISO(date, time), duration, remote, place,
    agenda: agenda.map((a) => a.trim()).filter(Boolean), invitees: [...who],
  }), onBack);
  return (
    <Modal open onClose={onBack ?? c.close} title={m ? "تعديل الاجتماع" : "اجتماع جديد"} subtitle="يصل المدعوين إشعار بالموعد" icon="calendar" size="lg"
      footer={<><Button variant="ghost" onClick={onBack ?? c.close}>إلغاء</Button>
        <Button onClick={submit} disabled={!ok || c.pending}>{c.pending ? "جارٍ الحفظ…" : m ? "حفظ" : "إنشاء وإرسال الدعوة"}</Button></>}>
      <FormError error={c.error} />
      <Field label="عنوان الاجتماع"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} placeholder="مثال: اجتماع التحضير للقاء 3" /></Field>
      <Group label="النوع">
        <div className="flex flex-wrap gap-2">{kinds.map((k) => <Pill key={k.key} on={kind === k.key} onClick={() => setKind(k.key)}>{k.label}</Pill>)}</div>
      </Group>
      {kind === "committee" && (
        <Group label="اللجنة">
          <div className="flex flex-wrap gap-2">{myCommittees.map((k) => <Pill key={k} on={committee === k} onClick={() => { setCommittee(k); if (!who.size) add(c.people.filter((p) => p.committees.includes(k)).map((p) => p.id)); }}>{committeeOf(k)}</Pill>)}</div>
        </Group>
      )}
      {kind === "review" && c.program.length > 0 && (
        <Field label="تقييم أي لقاء؟" hint="محضر التقييم لكل لقاء يكمل متطلب «محاضر ما بعد اللقاءات مغلقة».">
          <Select value={program} onChange={(e) => setProgram(e.target.value)}>
            <option value="">اختر اللقاء</option>
            {c.program.map((g) => <option key={g.id} value={g.id}>{g.label} · {formatDate(g.date)}</option>)}
          </Select>
        </Field>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="الوقت"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} step={900} /></Field>
        <Field label="المدة">
          <Select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
            {[30, 45, 60, 90, 120, 180].map((d) => <option key={d} value={d}>{d < 60 ? `${d} دقيقة` : d === 60 ? "ساعة" : d === 120 ? "ساعتان" : d === 90 ? "ساعة ونصف" : "3 ساعات"}</option>)}
          </Select>
        </Field>
      </div>
      <Group label="المكان">
        <div className="flex gap-2"><Pill on={!remote} onClick={() => setRemote(false)}>حضوري</Pill><Pill on={remote} onClick={() => setRemote(true)}>عن بعد</Pill></div>
      </Group>
      <Input value={place} onChange={(e) => setPlace(e.target.value)} maxLength={300} dir={remote ? "ltr" : undefined}
        placeholder={remote ? "رابط الاجتماع https://" : "المكان (اختياري)"} aria-label={remote ? "رابط الاجتماع" : "المكان"} />
      <Group label="بنود الاجتماع">
        <div className="flex flex-col gap-2">
          {agenda.map((a, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-7 text-center text-[14px] text-muted flex-none">{i + 1}</span>
              <Input value={a} onChange={(e) => setAgenda(agenda.map((x, j) => (j === i ? e.target.value : x)))} maxLength={200}
                placeholder={i === 0 ? "مثال: مراجعة جاهزية اللجان" : "بند"} aria-label={`البند ${i + 1}`} />
              <button type="button" aria-label="حذف البند" onClick={() => setAgenda(agenda.filter((_, j) => j !== i))}
                className="w-10 h-10 rounded-[12px] inline-flex items-center justify-center text-muted hover:bg-soft cursor-pointer flex-none"><Icon name="trash" size={18} /></button>
            </div>
          ))}
          {agenda.length < 20 && <Button variant="ghost" className="self-start" onClick={() => setAgenda([...agenda, ""])}><Icon name="plus" size={16} />بند</Button>}
        </div>
      </Group>
      <Group label={`المدعوون (${who.size})`} hint="أضف مجموعة بضغطة، أو اختر الأشخاص واحداً واحداً.">
        <div className="flex flex-wrap gap-2">
          {groups.filter(([, ids]) => ids.length).map(([l, ids]) => (
            <button key={l} type="button" onClick={() => add(ids)}
              className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-full text-[13px] font-semibold border border-dashed border-blue text-blue bg-surface cursor-pointer">
              <Icon name="users" size={16} />{l}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          {c.people.map((p) => <Pill key={p.id} on={who.has(p.id)} onClick={() => toggle(p.id)}>{p.name}</Pill>)}
        </div>
      </Group>
    </Modal>
  );
}

// ---------------------------------------------------------------- عرض الاجتماع والمحضر
export function MeetingView({ c, m, state, onEdit }: { c: Ctx; m: TeamMeeting; state: MState; onEdit: () => void }) {
  const manage = c.canManage(m) && m.status === "scheduled";
  const [att, setAtt] = useState<Record<string, Attendance>>(() =>
    Object.fromEntries(m.invitees.map((i) => [i.user_id, i.attendance ?? "present"])));
  const [notes, setNotes] = useState(m.notes ?? "");
  const [mode, setMode] = useState<"main" | "cancel" | "reopen">("main");
  const [reason, setReason] = useState("");
  const held = state !== "upcoming";
  const prog = c.program.find((g) => g.id === m.program_meeting_id);

  if (mode !== "main") {
    const cancel = mode === "cancel";
    return (
      <Modal open onClose={() => setMode("main")} title={cancel ? "إلغاء الاجتماع" : "إعادة فتح المحضر"} subtitle={m.title} icon={cancel ? "close" : "edit"}
        footer={<><Button variant="ghost" onClick={() => setMode("main")}>رجوع</Button>
          <Button disabled={reason.trim().length < 3 || c.pending} onClick={() => c.run(() => (cancel ? cancelMeeting : reopenMinutes)(c.projectId, m.id, reason), cancel ? undefined : () => setMode("main"))}>
            {cancel ? "إلغاء الاجتماع" : "إعادة الفتح"}</Button></>}>
        <FormError error={c.error} />
        <p className="m-0 text-[14px] text-muted">{cancel ? "يصل المدعوين إشعار بالإلغاء." : "يُسجل السبب في سجل التدقيق، ويرجع المحضر قابلاً للتعديل."}</p>
        <Field label="السبب"><Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
      </Modal>
    );
  }

  return (
    <Modal open onClose={c.close} title={m.title} subtitle={`${formatDate(m.starts_at)} · ${timeOf(m.starts_at)}`} icon="chat" size="lg"
      footer={
        manage ? (
          <>
            {!m.items.length && <Button variant="link" onClick={() => setMode("cancel")}>إلغاء الاجتماع</Button>}
            <span className="flex-1" />
            <Button variant="ghost" onClick={onEdit}><Icon name="edit" size={16} />تعديل</Button>
            <Button disabled={!held || c.pending} onClick={() => c.run(() => closeMinutes(c.projectId, m.id, notes, att))}>
              <Icon name="check" size={16} />إغلاق المحضر
            </Button>
          </>
        ) : m.status === "closed" ? (
          <>
            {c.canReopen && <Button variant="link" onClick={() => setMode("reopen")}>إعادة فتح المحضر</Button>}
            <span className="flex-1" />
            <Link href={`/projects/${c.projectId}/meetings/${m.id}/print`} className="inline-flex items-center gap-2 min-h-10 px-4 rounded-[12px] border border-line-strong bg-surface text-navy font-semibold text-[14px] no-underline">
              <Icon name="pdf" size={16} />المحضر PDF
            </Link>
          </>
        ) : null
      }>
      <FormError error={c.error} />
      <div className="flex flex-wrap gap-2">
        <Badge tone={M_STATE[state].tone}>{M_STATE[state].label}</Badge>
        <Badge>{m.kind === "committee" ? committeeOf(m.committee) : KIND_LABEL[m.kind]}</Badge>
        {prog && <Badge tone="info">تقييم {prog.label}</Badge>}
      </div>
      <div className="flex flex-col">
        <Row k="المكان" v={m.remote ? (m.place ? <a href={m.place} target="_blank" rel="noreferrer" dir="ltr" className="break-all">{m.place}</a> : "عن بعد") : m.place ?? "حضوري"} />
        <Row k="المدة" v={`${m.duration_min} دقيقة`} />
      </div>
      {m.agenda.length > 0 && (
        <Group label="البنود">
          <ol className="m-0 ps-5 flex flex-col gap-1 text-[15px]">{m.agenda.map((a, i) => <li key={i}>{a}</li>)}</ol>
        </Group>
      )}

      <Group label="الحضور" hint={manage && !held ? "يُسجل الحضور بعد انعقاد الاجتماع." : undefined}>
        <ul className="m-0 p-0 list-none flex flex-col">
          {m.invitees.map((i) => (
            <li key={i.user_id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-t border-line first:border-t-0">
              <span className="text-[15px]">{i.name}</span>
              {manage && held ? (
                <span className="flex gap-1.5">
                  {ATTENDANCE.map((a) => (
                    <button key={a.key} type="button" aria-pressed={att[i.user_id] === a.key} onClick={() => setAtt({ ...att, [i.user_id]: a.key })}
                      className={`min-h-10 px-3 rounded-full text-[13px] font-semibold border cursor-pointer ${att[i.user_id] === a.key ? "bg-navy text-white border-navy" : "bg-surface border-line-strong text-navy"}`}>
                      {a.label}
                    </button>
                  ))}
                </span>
              ) : (
                <span className="text-[13px] text-muted">{i.attendance ? ATTENDANCE.find((a) => a.key === i.attendance)?.label : "مدعو"}</span>
              )}
            </li>
          ))}
        </ul>
      </Group>

      <Group label="القرارات والتوصيات">
        {m.items.length === 0 ? <p className="m-0 text-[14px] text-muted">لا قرارات بعد.</p> : (
          <ul className="m-0 p-0 list-none flex flex-col">
            {m.items.map((i) => {
              const s = i.kind === "decision" ? decisionState(i.task, c.today) : null;
              return (
                <li key={i.id} className="flex items-center gap-3 py-2 border-t border-line first:border-t-0">
                  <Icon name={i.kind === "decision" ? "flag" : "idea"} size={18} className={i.kind === "decision" ? "text-blue flex-none" : "text-orange flex-none"} />
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="text-[15px] break-words">{i.body}</span>
                    <span className="text-[13px] text-muted break-words">
                      {i.kind === "decision"
                        ? [i.task?.assignee, i.task?.due_on ? formatDate(i.task.due_on) : null, i.task ? `المخرج: ${i.task.outputs.map((o) => OUTPUT_LABEL[o.type]).join(" + ")}` : null].filter(Boolean).join(" · ")
                        : `توصية${i.category ? ` · ${i.category}` : ""}`}
                    </span>
                  </span>
                  {s ? <Badge tone={D_STATE[s].tone}>{D_STATE[s].label}</Badge> : <Badge>توصية</Badge>}
                  {manage && (
                    <button type="button" aria-label="حذف" disabled={c.pending} onClick={() => c.run(() => removeItem(c.projectId, i.id), () => undefined)}
                      className="w-10 h-10 rounded-[12px] inline-flex items-center justify-center text-muted hover:bg-soft cursor-pointer flex-none"><Icon name="trash" size={18} /></button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Group>
      {manage && <AddItem c={c} m={m} />}

      {manage ? (
        <Field label="ملخص المحضر (اختياري)"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} placeholder="أهم ما دار في الاجتماع" /></Field>
      ) : m.notes ? (
        <Group label="ملخص المحضر"><p className="m-0 text-[15px] whitespace-pre-line">{m.notes}</p></Group>
      ) : null}
    </Modal>
  );
}

function AddItem({ c, m }: { c: Ctx; m: TeamMeeting }) {
  const [kind, setKind] = useState<"decision" | "recommendation">("decision");
  const [body, setBody] = useState("");
  const [owner, setOwner] = useState("");
  const [due, setDue] = useState("");
  const [outs, setOuts] = useState<Output[]>([{ type: "text" }]);
  const [action, setAction] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const isAction = outs.some((o) => o.type === "action");
  const toggle = (k: OutputType) => {
    const on = outs.some((o) => o.type === k);
    let n = on ? outs.filter((o) => o.type !== k) : [...outs, { type: k }];
    if (!on && (k === "check" || k === "action")) n = [{ type: k }];
    else if (!on) n = n.filter((o) => o.type !== "check" && o.type !== "action");
    setOuts(n.length ? n : [{ type: "text" }]);
  };
  const owners = m.committee ? [...c.people].sort((a, b) => Number(b.committees.includes(m.committee!)) - Number(a.committees.includes(m.committee!))) : c.people;
  const dec = kind === "decision";
  const ok = body.trim().length >= 3 && (!dec || (owner && due && (!isAction || action)));
  const reset = () => { setBody(""); setOwner(""); setDue(""); setOuts([{ type: "text" }]); setAction(""); setCat(null); };
  return (
    <div className="rounded-[12px] bg-soft p-3 flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Pill on={dec} onClick={() => setKind("decision")}>قرار يتحول لمهمة</Pill>
        <Pill on={!dec} onClick={() => setKind("recommendation")}>توصية للمشاريع القادمة</Pill>
      </div>
      <Input value={body} onChange={(e) => setBody(e.target.value)} maxLength={500} aria-label={dec ? "نص القرار" : "نص التوصية"}
        placeholder={dec ? "فعل واضح: يحجز، يرسل، يجهّز…" : "ما الذي نوصي به مستقبلاً؟"} />
      {dec ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="المسؤول">
              <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
                <option value="">اختر</option>
                {owners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
            <Field label="موعد التنفيذ"><Input type="date" value={due} min={c.today} onChange={(e) => setDue(e.target.value)} /></Field>
          </div>
          <Group label="المخرج المطلوب">
            <div className="flex flex-wrap gap-2">
              {OUTPUTS.map((o) => <Pill key={o.key} on={outs.some((x) => x.type === o.key)} onClick={() => toggle(o.key)}>{o.label}</Pill>)}
            </div>
          </Group>
          {isAction && (
            <Field label="الإجراء الذي يغلقها">
              <Select value={action} onChange={(e) => setAction(e.target.value)}>
                <option value="">اختر الإجراء</option>
                {ACTIONS.filter((a) => a.ready).map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
              </Select>
            </Field>
          )}
        </>
      ) : (
        <Group label="التصنيف (اختياري)">
          <div className="flex flex-wrap gap-2">{REC_CATEGORIES.map((x) => <Pill key={x} on={cat === x} onClick={() => setCat(cat === x ? null : x)}>{x}</Pill>)}</div>
        </Group>
      )}
      <Button className="self-start" disabled={!ok || c.pending}
        onClick={() => c.run(() => addItem({
          project: c.projectId, meeting: m.id, kind, body, owner: dec ? owner : null, due: dec ? due : null,
          outputs: outs, action: isAction ? action : null, category: dec ? null : cat,
        }), reset)}>
        <Icon name="plus" size={16} />{dec ? "إضافة القرار" : "إضافة التوصية"}
      </Button>
      {dec && <span className="text-[13px] text-muted">يصل المسؤول إشعار بمهمة جديدة، وتظهر في «المهام».</span>}
    </div>
  );
}

// ---------------------------------------------------------------- القرار
export function DecisionDialog({ c, item, meeting }: { c: Ctx; item: MeetingItem; meeting: TeamMeeting }) {
  const s = decisionState(item.task, c.today);
  const can = (c.canEdit || (!!item.task?.committee && c.headOf.includes(item.task.committee))) && ["open", "late", "review"].includes(s);
  const [act, setAct] = useState<"done" | "postpone" | "cancel" | null>(null);
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  const steps = [["قرار", true], ["مهمة مسندة", !!item.task], ["التنفيذ", s === "done" || s === "review"], ["منفذ", s === "done"]] as [string, boolean][];
  const ok = act === "done" || (act === "postpone" && !!due) || (act === "cancel" && note.trim().length >= 3);
  return (
    <Modal open onClose={c.close} title="قرار" subtitle={item.body} icon="flag"
      footer={can ? <><Button variant="ghost" onClick={c.close}>إغلاق</Button>
        <Button disabled={!ok || c.pending} onClick={() => c.run(() => decisionAction(c.projectId, item.id, act!, act === "postpone" ? due : null, note))}>حفظ</Button></> : null}>
      <FormError error={c.error} />
      <Badge tone={D_STATE[s].tone}>{D_STATE[s].label}</Badge>
      <div className="flex flex-col">
        <Row k="من اجتماع" v={meeting.title} />
        <Row k="المسؤول" v={item.task?.assignee ?? "—"} />
        <Row k="الموعد" v={item.task?.due_on ? formatDate(item.task.due_on) : "—"} />
      </div>
      <ol className="m-0 p-0 list-none flex gap-1">
        {steps.map(([l, d], i) => (
          <li key={l} className="flex-1 flex flex-col items-center gap-1 text-center">
            <span className={`w-full h-1.5 rounded-full ${d ? "bg-blue" : "bg-page"}`} />
            <span className={`text-[12px] ${d ? "text-navy font-semibold" : "text-muted"}`}>{i + 1}. {l}</span>
          </li>
        ))}
      </ol>
      {item.task && <Link href={`/projects/${c.projectId}/tasks?t=${item.task.id}`} className="self-start inline-flex items-center gap-1 min-h-10 font-semibold">فتح المهمة<Icon name="forward" size={16} /></Link>}
      {can && (
        <>
          <Group label="المتابعة">
            <div className="flex flex-wrap gap-2">
              <Pill on={act === "done"} onClick={() => setAct("done")}>تم التنفيذ</Pill>
              <Pill on={act === "postpone"} onClick={() => setAct("postpone")}>تأجيل</Pill>
              <Pill on={act === "cancel"} onClick={() => setAct("cancel")}>إلغاء</Pill>
            </div>
          </Group>
          {act === "postpone" && <Field label="الموعد الجديد"><Input type="date" min={c.today} value={due} onChange={(e) => setDue(e.target.value)} /></Field>}
          {act === "cancel" && <Field label="سبب الإلغاء"><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>}
        </>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- التوصية
export function RecDialog({ c, item, meeting }: { c: Ctx; item: MeetingItem; meeting: TeamMeeting }) {
  const can = c.canManage(meeting);
  const [cat, setCat] = useState<string | null>(item.category);
  const [kn, setKn] = useState(item.to_knowledge);
  return (
    <Modal open onClose={c.close} title="توصية" subtitle={`من ${meeting.title}`} icon="idea"
      footer={can ? <><Button variant="ghost" onClick={c.close}>إلغاء</Button>
        <Button disabled={c.pending} onClick={() => c.run(() => setRecommendation(c.projectId, item.id, cat, kn))}>حفظ</Button></> : null}>
      <FormError error={c.error} />
      <p className="m-0 text-[16px] leading-7">{item.body}</p>
      <Group label="التصنيف">
        <div className="flex flex-wrap gap-2">{REC_CATEGORIES.map((x) => <Pill key={x} on={cat === x} disabled={!can} onClick={() => setCat(cat === x ? null : x)}>{x}</Pill>)}</div>
      </Group>
      <Group label="الحالة" hint="المنقولة للمعرفة تظهر لمن يخطط المشاريع القادمة (مع قاعدة المعرفة في المرحلة 8).">
        <div className="flex gap-2"><Pill on={kn} disabled={!can} onClick={() => setKn(true)}>تُنقل للمعرفة</Pill><Pill on={!kn} disabled={!can} onClick={() => setKn(false)}>مسودة</Pill></div>
      </Group>
    </Modal>
  );
}
