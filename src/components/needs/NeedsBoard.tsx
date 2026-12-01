"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Card, CardTitle, Caption } from "@/components/ui/Card";
import { Field, FormError, Input, Select, Textarea } from "@/components/settings/form";
import { COMMITTEE_LABEL, type Committee } from "@/lib/team";
import { formatDate, formatSAR } from "@/lib/format";
import {
  NEED_SOURCE, NEED_STATUS, OPEN_NEED, READY_NEED, UNITS, needActions,
  type Need, type NeedSource, type StockItem,
} from "@/lib/needs";
import { cancelNeed, processNeed, requestNeed } from "@/app/(app)/needs/actions";

export type MeetingOpt = { id: string; label: string };

type Mode = "committee" | "project" | "global";

/**
 * لوحة الاحتياجات: في صفحة اللجنة (احتياجاتها وطلب جديد)، وفي صفحة المشروع (كل اللجان،
 * وتعالجها اللوجستية)، وفي الصفحة العامة (كل المشاريع، ومسؤول المستودع يسلّم ويستلم).
 */
export function NeedsBoard({
  mode, needs, stock, meetings = [], projectId, committee, requestCommittees = [], canCancel = [], processable = [], logisticsOff = false,
}: {
  mode: Mode;
  needs: Need[];
  stock: StockItem[];
  meetings?: MeetingOpt[];
  projectId?: string;
  committee?: Committee;
  /** اللجان التي يطلب لها المستخدم (فارغة = لا طلب) */
  requestCommittees?: Committee[];
  /** اللجان التي يلغي طلباتها */
  canCancel?: Committee[];
  /** المشاريع التي يعالج احتياجاتها، أو «all» */
  processable?: string[] | "all";
  /** اللجنة اللوجستية موقوفة في المشروع: يعالج قائد المشروع */
  logisticsOff?: boolean;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sf, setSf] = useState<string | null>(null);
  const [gb, setGb] = useState<"committee" | "meeting" | "project">(mode === "global" ? "project" : mode === "committee" ? "meeting" : "committee");
  const [open, setOpen] = useState<Need | null>(null);
  const [newDlg, setNewDlg] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "تعذّر التنفيذ");
      after?.();
      router.refresh();
    });

  const canProcess = (n: Need) => processable === "all" || processable.includes(n.project_id);
  const meetingLabel = (id: string | null) => meetings.find((m) => m.id === id)?.label ?? (mode === "global" ? null : "التحضير وكل اللقاءات");
  const live = needs.filter((n) => n.status !== "cancelled");
  const kpis: [string, string, number][] = [
    ["open", "قيد المعالجة", live.filter((n) => OPEN_NEED.includes(n.status)).length],
    ["reserved", "محجوز من المستودع", live.filter((n) => n.status === "reserved").length],
    ["ready", "جاهز أو مُسلَّم", live.filter((n) => n.status !== "reserved" && READY_NEED.includes(n.status)).length],
    ["rejected", "مرفوض", live.filter((n) => n.status === "rejected").length],
  ];
  const t = q.trim();
  const rows = needs.filter((n) =>
    (!t || n.title.includes(t) || n.project_name.includes(t)) &&
    (sf === null ? n.status !== "cancelled"
      : sf === "open" ? OPEN_NEED.includes(n.status)
        : sf === "ready" ? n.status !== "reserved" && READY_NEED.includes(n.status) : n.status === sf));
  const keyOf = (n: Need) => (gb === "committee" ? COMMITTEE_LABEL[n.committee] : gb === "project" ? n.project_name || "مشروع" : meetingLabel(n.meeting_id) ?? "بدون لقاء");
  const groups = [...new Set(rows.map(keyOf))].map((k) => ({ name: k, rows: rows.filter((n) => keyOf(n) === k) }));

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>
          <Icon name="package" size={22} className="text-blue" />
          {mode === "committee" ? "احتياجات اللجنة" : "الاحتياجات"}
        </CardTitle>
        {requestCommittees.length > 0 && (
          <Button onClick={() => setNewDlg(true)}>
            <Icon name="plus" size={16} />
            طلب احتياج
          </Button>
        )}
      </div>
      <Caption>
        {mode === "committee" ? "المستودع أولاً: ما يتوفر يُحجز باسم اللجنة فوراً، وغيره يصل للجنة اللوجستية للشراء أو الاستعارة."
          : mode === "project" ? `كل احتياجات المشروع من كل اللجان في مكان واحد. ${logisticsOff ? "قائد المشروع يعالجها لأن اللجنة اللوجستية موقوفة" : "اللجنة اللوجستية تعالجها"}: المستودع أولاً، ثم الشراء أو الاستعارة.`
            : "احتياجات كل مشاريعك. مسؤول المستودع يسلّم المحجوز ويستلمه بعد اللقاء."}
      </Caption>
      <FormError error={error} />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {kpis.map(([k, l, v]) => (
          <button key={k} type="button" onClick={() => setSf(sf === k ? null : k)} aria-pressed={sf === k}
            className={`rounded-[12px] p-3 text-start cursor-pointer flex flex-col gap-0.5 ${sf === k ? "bg-navy text-white" : "bg-page hover:bg-blue-tint"}`}>
            <span className={`text-[13px] ${sf === k ? "text-on-navy" : "text-muted"}`}>{l}</span>
            <span className="font-display font-semibold text-[20px]">{v}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {needs.length > 6 && (
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالصنف" aria-label="ابحث في الاحتياجات" className="flex-1 min-w-[180px]" />
        )}
        <div className="flex gap-2 overflow-x-auto [&>button]:flex-none [&>button]:whitespace-nowrap">
          {mode === "global" && <Pill on={gb === "project"} onClick={() => setGb("project")}>حسب المشروع</Pill>}
          {mode !== "committee" && <Pill on={gb === "committee"} onClick={() => setGb("committee")}>حسب اللجنة</Pill>}
          {mode !== "global" && <Pill on={gb === "meeting"} onClick={() => setGb("meeting")}>حسب اللقاء</Pill>}
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="rounded-[12px] border border-dashed border-line-strong p-4 text-center text-[14px] text-muted">
          {needs.length ? "لا نتائج." : "لا احتياجات بعد."}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((g) => (
            <div key={g.name} className="flex flex-col gap-2">
              <span className="flex items-center justify-between text-[14px]">
                <b>{g.name} ({g.rows.length})</b>
                <span className="text-muted text-[13px]">{g.rows.filter((n) => READY_NEED.includes(n.status)).length} جاهز</span>
              </span>
              <ul className="flex flex-col gap-2">
                {g.rows.map((n) => {
                  const st = NEED_STATUS[n.status];
                  const meta = [
                    gb !== "committee" && mode !== "committee" ? COMMITTEE_LABEL[n.committee] : null,
                    gb !== "meeting" && mode !== "global" ? meetingLabel(n.meeting_id) : null,
                    gb !== "project" && mode === "global" ? n.project_name : null,
                    NEED_SOURCE[n.source],
                    n.cost !== null ? formatSAR(Number(n.cost)) : null,
                  ].filter(Boolean).join(" · ");
                  return (
                    <li key={n.id}>
                      <button type="button" onClick={() => setOpen(n)}
                        className="w-full text-start rounded-[12px] border border-line bg-surface hover:bg-page p-3 flex items-center gap-3 cursor-pointer">
                        <span className="w-9 h-9 rounded-[10px] bg-blue-tint text-blue inline-flex items-center justify-center flex-none">
                          <Icon name={n.source === "warehouse" ? "archive" : n.source === "lend" ? "users" : "package"} size={18} />
                        </span>
                        <span className="flex-1 min-w-0 flex flex-col">
                          <span className="font-semibold text-[15px]">{n.title} ({n.qty} {n.unit})</span>
                          <span className="text-[13px] text-muted line-clamp-1">{meta}</span>
                        </span>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {open && (
        <NeedDialog
          need={open}
          stock={stock}
          meetingLabel={meetingLabel(open.meeting_id)}
          canCancel={canCancel.includes(open.committee)}
          canProcess={canProcess(open)}
          pending={pending}
          onClose={() => setOpen(null)}
          onCancel={() => run(() => cancelNeed(open.project_id, open.id), () => setOpen(null))}
          onProcess={(a, cost, note, wh) => run(() => processNeed(open.project_id, open.id, a, cost, note, wh), () => setOpen(null))}
        />
      )}
      {newDlg && projectId && (
        <RequestDialog
          committees={requestCommittees}
          initial={committee ?? requestCommittees[0]}
          stock={stock}
          meetings={meetings}
          pending={pending}
          onClose={() => setNewDlg(false)}
          onSend={(v) => run(() => requestNeed({ ...v, project: projectId }), () => setNewDlg(false))}
        />
      )}
    </Card>
  );
}

function Steps({ need }: { need: Need }) {
  const s = need.status;
  const k = s === "new" ? 1 : s === "to_buy" || s === "lend" ? 2 : s === "reserved" || s === "bought" ? 3 : s === "delivered" || s === "returned" ? 4 : 1;
  const steps = ["طلب", "تحقق المستودع", need.source === "warehouse" ? "حجز" : need.source === "lend" ? "استعارة" : "شراء", "تسليم"];
  if (s === "rejected" || s === "cancelled") return null;
  return (
    <ol className="flex gap-1 m-0 p-0 list-none" aria-label="مراحل الطلب">
      {steps.map((x, i) => (
        <li key={x} className="flex-1 flex flex-col gap-1 items-center text-center">
          <span className={`h-1.5 w-full rounded-full ${i < k ? "bg-success" : i === k ? "bg-blue" : "bg-surface-2"}`} />
          <span className={`text-[12px] ${i <= k ? "text-navy font-semibold" : "text-muted"}`}>{x}</span>
        </li>
      ))}
    </ol>
  );
}

function NeedDialog({ need, stock, meetingLabel, canCancel, canProcess, pending, onClose, onCancel, onProcess }: {
  need: Need; stock: StockItem[]; meetingLabel: string | null; canCancel: boolean; canProcess: boolean; pending: boolean;
  onClose: () => void; onCancel: () => void; onProcess: (a: string, cost: string, note: string, wh: string | null) => void;
}) {
  const acts = canProcess ? needActions(need) : [];
  const [act, setAct] = useState<string | null>(null);
  const [cost, setCost] = useState("");
  const [note, setNote] = useState("");
  const match = stock.filter((s) => s.available >= need.qty && (s.name.includes(need.title) || need.title.includes(s.name)));
  const [wh, setWh] = useState<string>(match[0]?.id ?? "");
  const cancellable = canCancel && ["new", "reserved", "to_buy", "lend"].includes(need.status);
  const [confirm, setConfirm] = useState(false);
  const st = NEED_STATUS[need.status];
  const ready = act === null ? false
    : act === "reserve" ? !!wh : act === "bought" ? cost.trim() !== "" : act === "lend" ? note.trim().length >= 2 : act === "reject" ? note.trim().length >= 3 : true;
  const rows: [string, string | null][] = [
    ["اللجنة", COMMITTEE_LABEL[need.committee]],
    ["المشروع", need.project_name || null],
    ["مطلوب في", meetingLabel],
    ["الكمية", `${need.qty} ${need.unit}`],
    ["المصدر", NEED_SOURCE[need.source]],
    ["التكلفة", need.cost !== null ? formatSAR(Number(need.cost)) : null],
    ["طلبه", need.requester?.full_name ? `${need.requester.full_name} · ${formatDate(need.created_at)}` : formatDate(need.created_at)],
  ];
  return (
    <Modal open onClose={onClose} title={need.title} subtitle={COMMITTEE_LABEL[need.committee]} icon="package" size="lg"
      footer={
        <div className="flex flex-wrap justify-between gap-2 w-full">
          <span>
            {cancellable && (confirm ? (
              <Button className="bg-danger! hover:bg-danger!" disabled={pending} onClick={onCancel}>تأكيد إلغاء الطلب</Button>
            ) : (
              <Button variant="ghost" onClick={() => setConfirm(true)}>إلغاء الطلب</Button>
            ))}
          </span>
          <span className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>إغلاق</Button>
            {acts.length > 0 && (
              <Button disabled={!ready || pending} onClick={() => onProcess(act!, cost, note, act === "reserve" ? wh : null)}>تنفيذ</Button>
            )}
          </span>
        </div>
      }>
      <div className="flex flex-col gap-4">
        <span><Badge tone={st.tone}>{st.label}</Badge></span>
        <Steps need={need} />
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 m-0">
          {rows.filter(([, v]) => v).map(([l, v]) => (
            <div key={l} className="flex flex-col">
              <dt className="text-[13px] text-muted">{l}</dt>
              <dd className="m-0 text-[14.5px]">{v}</dd>
            </div>
          ))}
        </dl>
        {need.note && <div className="rounded-[12px] bg-page p-3 text-[14px]"><b>ملاحظة الطلب:</b> {need.note}</div>}
        {need.decision_note && (
          <div className={`rounded-[12px] p-3 text-[14px] ${need.status === "rejected" ? "bg-danger-bg text-danger" : "bg-blue-tint"}`}>
            <b>{need.status === "rejected" ? "سبب الرفض:" : "ملاحظة اللوجستية:"}</b> {need.decision_note}
          </div>
        )}
        <Caption>
          {need.source === "warehouse" ? "يُسلَّم من المستودع قبل اللقاء، ويُرجع بعده." : need.source === "purchase" ? "يُشترى وتُرفق فاتورته في الميزانية." : "يُستعار أو يأتي برعاية، ويُرجع لصاحبه بعد اللقاء."}
        </Caption>

        {acts.length > 0 && (
          <div className="rounded-[12px] border border-line p-3 flex flex-col gap-3">
            <span className="font-semibold text-[14px]">معالجة الطلب</span>
            <div className="flex flex-wrap gap-2">
              {acts.map((a) => <Pill key={a.key} on={act === a.key} onClick={() => setAct(act === a.key ? null : a.key)}>{a.label}</Pill>)}
            </div>
            {act === "reserve" && (
              <Field label="الصنف من المستودع" hint={stock.length ? "تظهر الأصناف التي يكفي المتوفر منها." : undefined}>
                <Select value={wh} onChange={(e) => setWh(e.target.value)}>
                  <option value="">اختر الصنف</option>
                  {stock.filter((s) => s.available >= need.qty).map((s) => (
                    <option key={s.id} value={s.id}>{s.name} · متوفر {s.available} {s.unit}</option>
                  ))}
                </Select>
              </Field>
            )}
            {act === "bought" && (
              <Field label="التكلفة (ريال)">
                <Input type="number" inputMode="decimal" min={0} value={cost} onChange={(e) => setCost(e.target.value)} />
              </Field>
            )}
            {(act === "lend" || act === "reject" || act === "deliver") && (
              <Field label={act === "lend" ? "ممن الاستعارة أو الرعاية" : act === "reject" ? "سبب الرفض" : "ملاحظة (اختياري)"}>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
              </Field>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

type RequestValues = { committee: Committee; title: string; qty: string; unit: string; meeting: string | null; note: string; source: NeedSource; whItem: string | null };

function RequestDialog({ committees, initial, stock, meetings, pending, onClose, onSend }: {
  committees: Committee[]; initial: Committee; stock: StockItem[]; meetings: MeetingOpt[]; pending: boolean;
  onClose: () => void; onSend: (v: RequestValues) => void;
}) {
  const [c, setC] = useState<Committee>(initial);
  const [title, setTitle] = useState("");
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState("قطعة");
  const [meeting, setMeeting] = useState("");
  const [note, setNote] = useState("");
  const [source, setSource] = useState<NeedSource>("purchase");
  const [whItem, setWhItem] = useState<string | null>(null);
  const t = title.trim();
  const n = Number(qty) || 0;
  const hits = t.length >= 2 ? stock.filter((s) => s.name.includes(t) || t.includes(s.name)).slice(0, 5) : [];
  const picked = stock.find((s) => s.id === whItem);
  const enough = picked ? picked.available >= n : false;
  const msg = !t ? "اكتب الصنف لنتحقق من المستودع."
    : picked ? (enough ? `متوفر في المستودع (${picked.available} ${picked.unit})، وسيُحجز باسم اللجنة فوراً.` : `المتوفر ${picked.available} فقط. قلّل العدد أو اطلبه شراءً.`)
      : hits.length ? "وجدنا أصنافاً مشابهة في المستودع. اختر واحداً منها للحجز." : "غير موجود في المستودع، فيصل للجنة اللوجستية لتشتريه أو تستعيره.";
  const pick = (id: string) => {
    const s = stock.find((x) => x.id === id)!;
    setWhItem(id); setSource("warehouse"); setTitle(s.name); setUnit(s.unit);
  };
  const ok = n >= 1 && (source === "warehouse" ? !!whItem && enough : t.length >= 2);
  return (
    <Modal open onClose={onClose} title="طلب احتياج" subtitle="المستودع أولاً، ثم الشراء" icon="package" size="lg"
      footer={
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={!ok || pending}
            onClick={() => onSend({ committee: c, title: t, qty, unit, meeting: meeting || null, note, source, whItem: source === "warehouse" ? whItem : null })}>
            إرسال الطلب
          </Button>
        </div>
      }>
      <div className="flex flex-col gap-4">
        {committees.length > 1 && (
          <Field label="اللجنة">
            <Select value={c} onChange={(e) => setC(e.target.value as Committee)}>
              {committees.map((x) => <option key={x} value={x}>{COMMITTEE_LABEL[x]}</option>)}
            </Select>
          </Field>
        )}
        <Field label="الصنف">
          <Input value={title} maxLength={120} placeholder="مثال: بروجكتر"
            onChange={(e) => { setTitle(e.target.value); if (whItem) { setWhItem(null); setSource("purchase"); } }} />
        </Field>
        {hits.length > 0 && !picked && (
          <ul className="flex flex-col gap-1.5">
            {hits.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => pick(s.id)} disabled={s.available < 1}
                  className="w-full text-start rounded-[10px] border border-line px-3 min-h-11 flex items-center gap-2 text-[14px] cursor-pointer hover:bg-page disabled:opacity-60 disabled:cursor-not-allowed">
                  <Icon name="archive" size={16} className="text-blue" />
                  <span className="flex-1">{s.name}{s.location ? ` · ${s.location}` : ""}</span>
                  <span className={s.available ? "text-[#0d7a63] font-semibold" : "text-muted"}>{s.available ? `متوفر ${s.available}` : "غير متوفر"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className={`rounded-[12px] p-3 text-[14px] flex gap-2 ${picked && enough ? "bg-success-bg text-[#0d7a63]" : picked ? "bg-warning-bg text-[#8f5a00]" : "bg-blue-tint"}`}>
          <Icon name={picked ? "archive" : "info"} size={18} />
          {msg}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="العدد">
            <Input type="number" inputMode="numeric" min={1} max={10000} value={qty} onChange={(e) => setQty(e.target.value)} />
          </Field>
          <Field label="الوحدة">
            <Select value={unit} onChange={(e) => setUnit(e.target.value)} disabled={!!picked}>
              {[...new Set([unit, ...UNITS])].map((u) => <option key={u}>{u}</option>)}
            </Select>
          </Field>
        </div>
        {!picked && (
          <Field label="المصدر المقترح">
            <div className="flex flex-wrap gap-2">
              <Pill on={source === "purchase"} onClick={() => setSource("purchase")}>شراء</Pill>
              <Pill on={source === "lend"} onClick={() => setSource("lend")}>استعارة أو رعاية</Pill>
            </div>
          </Field>
        )}
        <Field label="مطلوب في">
          <Select value={meeting} onChange={(e) => setMeeting(e.target.value)}>
            <option value="">التحضير وكل اللقاءات</option>
            {meetings.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </Select>
        </Field>
        <Field label="ملاحظة (اختياري)">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="مواصفات أو مكان التسليم" />
        </Field>
      </div>
    </Modal>
  );
}
