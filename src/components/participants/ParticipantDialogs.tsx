"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Field, FormError, Group, Input, Select } from "@/components/settings/form";
import { formatDate, formatSAR } from "@/lib/format";
import {
  DISCOUNT, IMPORT_FIELDS, PAY, REFUND, SEAT, SOURCE, WITHDRAW_REASONS, autoDistribute, countLabel, latinDigits, payFromText,
  type Discount, type PGroup, type Participant, type Pay, type Withdraw,
} from "@/lib/participants";
import { readSheet } from "@/lib/sheet";
import {
  importParticipants, participantHistory, saveParticipant, withdrawParticipant, type HistoryRow,
} from "@/app/(app)/projects/[id]/participants/actions";

type Run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => void;
type Base = { pending: boolean; error: string | null; onClose: () => void };

function Foot({ onClose, ok, okLabel, disabled }: { onClose: () => void; ok: () => void; okLabel: string; disabled?: boolean }) {
  return (
    <>
      <Button variant="ghost" onClick={onClose}>إلغاء</Button>
      <Button onClick={ok} disabled={disabled}>{okLabel}</Button>
    </>
  );
}

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3 py-2 border-t border-line first:border-t-0">
    <span className="text-[13px] text-muted flex-none">{k}</span>
    <span className="text-[15px] text-end break-words min-w-0">{v}</span>
  </div>
);

// ---------------------------------------------------------------- بطاقة المشارك
export function PersonDialog({
  p, groups, canManage, healthFor, dietOnly, onClose, onEdit, onWithdraw, onRestore, onDelete, onMove, pending, error,
}: Base & {
  p: Participant; groups: PGroup[]; canManage: boolean; healthFor: boolean; dietOnly: boolean;
  onEdit: () => void; onWithdraw: () => void; onRestore: () => void; onDelete: () => void; onMove: (g: string) => void;
}) {
  const [hist, setHist] = useState<HistoryRow[] | null>(null);
  useEffect(() => {
    let live = true;
    participantHistory(p.id).then((r) => live && setHist(r.ok ? r.data : []));
    return () => { live = false; };
  }, [p.id]);
  const g = groups.find((x) => x.id === p.group_id);
  const w = p.withdraw;
  const phone = p.guardian_phone;
  return (
    <Modal open onClose={onClose} title={p.name} subtitle={p.status === "withdrawn" ? "منسحب" : g?.name ?? "بلا مجموعة"} icon="user" size="lg"
      footer={canManage ? (
        p.status === "withdrawn" ? <Button variant="ghost" onClick={onRestore} disabled={pending}><Icon name="back" size={16} />التراجع عن الانسحاب</Button>
          : p.status === "active" ? (
            <>
              {p.source !== "store" && p.pay !== "paid" && <Button variant="link" onClick={onDelete} disabled={pending}>حذف الإدخال</Button>}
              <span className="flex-1" />
              <Button variant="ghost" onClick={onWithdraw} disabled={pending}>تسجيل انسحاب</Button>
              <Button onClick={onEdit} disabled={pending}><Icon name="edit" size={16} />تعديل</Button>
            </>
          ) : null
      ) : null}>
      <FormError error={error} />
      <div className="flex flex-wrap gap-2">
        {p.status === "withdrawn" ? <Badge>منسحب</Badge> : <Badge tone={PAY[p.pay].tone}>{p.pay === "grant" && p.discount ? DISCOUNT[p.discount] : PAY[p.pay].label}</Badge>}
        <Badge>{SOURCE[p.source]}</Badge>
        {p.returning && <Badge tone="info">سبق له التسجيل</Badge>}
      </div>
      <div className="flex flex-col">
        <Row k="العمر" v={p.age ? `${p.age} سنة` : "غير مدخل"} />
        <Row k="ولي الأمر" v={[p.guardian_name, phone].filter(Boolean).join(" · ") || "غير مدخل"} />
        {p.discount_note && <Row k="ملاحظة الخصم" v={p.discount_note} />}
        {p.status === "active" && canManage && (
          <div className="flex items-center justify-between gap-3 py-2 border-t border-line">
            <span className="text-[13px] text-muted">المجموعة</span>
            <Select value={p.group_id ?? ""} onChange={(e) => onMove(e.target.value)} disabled={pending} aria-label="المجموعة" className="max-w-[220px]">
              {!p.group_id && <option value="">بلا مجموعة</option>}
              {groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </Select>
          </div>
        )}
        {w && <Row k="الانسحاب" v={`${w.reason} · ${REFUND[w.refund]}${w.amount ? ` ${formatSAR(w.amount)}` : ""} · ${SEAT[w.seat]} · ${formatDate(w.at)}`} />}
      </div>
      {phone && (
        <div className="flex flex-wrap gap-2">
          <a href={`tel:${phone}`} className="inline-flex items-center gap-2 min-h-10 px-3 rounded-[12px] border border-line-strong text-navy no-underline text-[14px] font-semibold">
            <Icon name="phone" size={18} />اتصال بولي الأمر
          </a>
          <a href={`https://wa.me/966${phone.slice(1)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 min-h-10 px-3 rounded-[12px] border border-line-strong text-navy no-underline text-[14px] font-semibold">
            <Icon name="whatsapp" size={18} />واتساب
          </a>
        </div>
      )}
      {(healthFor || dietOnly) && (
        <div className="rounded-[12px] bg-page p-3 flex flex-col">
          <span className="text-[14px] font-semibold flex items-center gap-2"><Icon name="heart" size={18} className="text-blue" />{dietOnly ? "الحاجة الغذائية" : "الملف الصحي"}</span>
          {!dietOnly && (
            <>
              <Row k="الحالة" v={p.health?.condition || "لا يوجد"} />
              <Row k="الحساسية" v={p.health?.allergy || "لا يوجد"} />
              <Row k="الأدوية" v={p.health?.meds || "لا يوجد"} />
              <Row k="للطوارئ" v={p.health?.emergency || "غير مدخل"} />
            </>
          )}
          <Row k="الحاجة الغذائية" v={p.diet || "لا يوجد"} />
          {!dietOnly && <span className="text-[13px] text-muted pt-1">الملف الصحي يظهر لقائد المشروع ومن فوقه، ولمشرف مجموعته فقط.</span>}
        </div>
      )}
      <div className="flex flex-col gap-1">
        <span className="text-[14px] font-semibold">برامجه السابقة في عنان</span>
        {hist === null ? <span className="text-[13px] text-muted">جارٍ التحميل…</span>
          : hist.length === 0 ? <span className="text-[13px] text-muted">أول برنامج له في عنان.</span>
            : (
              <ul className="m-0 p-0 list-none flex flex-col">
                {hist.map((h) => (
                  <li key={h.project_id + h.created_at} className="flex justify-between gap-3 py-1.5 border-t border-line first:border-t-0 text-[14px]">
                    <span>{h.project_name}</span>
                    <span className="text-muted text-[13px]">{h.status === "withdrawn" ? "انسحب" : h.group_name ?? "—"} · {formatDate(h.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- إضافة أو تعديل
export function PersonForm({
  projectId, p, groups, run, pending, error, onClose,
}: Base & { projectId: string; p: Participant | null; groups: PGroup[]; run: Run }) {
  const [f, setF] = useState({
    name: p?.name ?? "", age: p?.age ? String(p.age) : "", guardian_name: p?.guardian_name ?? "", guardian_phone: p?.guardian_phone ?? "",
    pay: (p?.pay ?? "paid") as Pay, discount: (p?.discount ?? null) as Discount | null, discount_note: p?.discount_note ?? "",
    diet: p?.diet ?? "", group: p?.group_id ?? "",
    hasHealth: !!(p?.health && (p.health.condition || p.health.allergy || p.health.meds || p.health.emergency)),
    condition: p?.health?.condition ?? "", allergy: p?.health?.allergy ?? "", meds: p?.health?.meds ?? "", emergency: p?.health?.emergency ?? "",
  });
  const set = (k: keyof typeof f, v: unknown) => setF({ ...f, [k]: v });
  const save = () => run(() => saveParticipant({
    id: p?.id ?? null, project: projectId, name: f.name, age: f.age ? Number(latinDigits(f.age)) : null,
    guardian_name: f.guardian_name, guardian_phone: latinDigits(f.guardian_phone), pay: f.pay,
    discount: f.pay === "grant" ? f.discount : null, discount_note: f.discount_note, diet: f.diet, group: f.group || null,
    health: f.hasHealth ? { condition: f.condition, allergy: f.allergy, meds: f.meds, emergency: f.emergency }
      : { condition: "", allergy: "", meds: "", emergency: "" },
  }), onClose);
  return (
    <Modal open onClose={onClose} title={p ? "تعديل المشارك" : "إضافة مشارك"} subtitle={p ? p.name : "تسجيل يدوي"} icon={p ? "edit" : "plus"} size="lg"
      footer={<Foot onClose={onClose} ok={save} okLabel={p ? "حفظ" : "إضافة"} disabled={pending || f.name.trim().length < 2} />}>
      <FormError error={error} />
      {!p && <p className="m-0 text-[14px] text-muted">لمن سجّل خارج المتجر. يُوزَّع على أصغر مجموعة تلقائياً، وتقدر تغييرها.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_120px] gap-3">
        <Field label="اسم المشارك"><Input value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={120} /></Field>
        <Field label="العمر"><Input inputMode="numeric" value={f.age} onChange={(e) => set("age", e.target.value)} maxLength={2} /></Field>
        <Field label="اسم ولي الأمر"><Input value={f.guardian_name} onChange={(e) => set("guardian_name", e.target.value)} maxLength={120} /></Field>
        <Field label="جوال ولي الأمر"><Input inputMode="tel" dir="ltr" placeholder="05xxxxxxxx" value={f.guardian_phone} onChange={(e) => set("guardian_phone", e.target.value)} maxLength={14} className="text-end" /></Field>
      </div>
      <Group label="الدفع">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(PAY) as Pay[]).map((k) => <Pill key={k} on={f.pay === k} onClick={() => set("pay", k)}>{PAY[k].label}</Pill>)}
        </div>
      </Group>
      {f.pay === "grant" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="نوع الإعفاء أو الخصم">
            <Select value={f.discount ?? ""} onChange={(e) => set("discount", (e.target.value || null) as Discount | null)}>
              <option value="">اختر</option>
              {(Object.keys(DISCOUNT) as Discount[]).map((k) => <option key={k} value={k}>{DISCOUNT[k]}</option>)}
            </Select>
          </Field>
          <Field label={f.discount === "special" ? "بموافقة" : "ملاحظة (اختياري)"} hint={f.discount === "special" ? "الخصم الخاص بموافقة مدير المشاريع أو قائد المرحلة." : undefined}>
            <Input value={f.discount_note} onChange={(e) => set("discount_note", e.target.value)} maxLength={200} />
          </Field>
        </div>
      )}
      {groups.length > 0 && (
        <Field label="المجموعة">
          <Select value={f.group} onChange={(e) => set("group", e.target.value)}>
            <option value="">{p ? "بلا مجموعة" : "تلقائياً (أصغر مجموعة)"}</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </Select>
        </Field>
      )}
      <Field label="الحاجة الغذائية" hint="تراها لجنة التغذية لتجهيز البدائل."><Input value={f.diet} onChange={(e) => set("diet", e.target.value)} maxLength={200} placeholder="مثل: بدون مكسرات" /></Field>
      <Group label="الملف الصحي">
        <div className="flex flex-wrap gap-2">
          <Pill on={!f.hasHealth} onClick={() => set("hasHealth", false)}>لا يوجد</Pill>
          <Pill on={f.hasHealth} onClick={() => set("hasHealth", true)}>يوجد</Pill>
        </div>
      </Group>
      {f.hasHealth && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="الحالة"><Input value={f.condition} onChange={(e) => set("condition", e.target.value)} maxLength={300} /></Field>
          <Field label="الحساسية"><Input value={f.allergy} onChange={(e) => set("allergy", e.target.value)} maxLength={300} /></Field>
          <Field label="الأدوية"><Input value={f.meds} onChange={(e) => set("meds", e.target.value)} maxLength={300} /></Field>
          <Field label="رقم للطوارئ"><Input value={f.emergency} onChange={(e) => set("emergency", e.target.value)} maxLength={120} /></Field>
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- الانسحاب
export function WithdrawDialog({ projectId, p, run, pending, error, onClose }: Base & { projectId: string; p: Participant; run: Run }) {
  const [reason, setReason] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const [refund, setRefund] = useState<Withdraw["refund"]>(p.pay === "paid" ? "refund" : "unpaid");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"store" | "bank">("store");
  const [seat, setSeat] = useState<Withdraw["seat"]>("waitlist");
  const why = reason === "أخرى" ? other.trim() : reason ?? "";
  const ok = () => run(() => withdrawParticipant({
    project: projectId, id: p.id, reason: why, refund,
    amount: refund === "refund" ? Number(latinDigits(amount)) || null : null, method: refund === "refund" ? method : null, seat,
  }), onClose);
  return (
    <Modal open onClose={onClose} title="تسجيل انسحاب" subtitle={p.name} icon="back"
      footer={<Foot onClose={onClose} ok={ok} okLabel="تسجيل الانسحاب" disabled={pending || why.length < 2 || (refund === "refund" && !Number(latinDigits(amount)))} />}>
      <FormError error={error} />
      <Group label="السبب">
        <div className="flex flex-wrap gap-2">{WITHDRAW_REASONS.map((r) => <Pill key={r} on={reason === r} onClick={() => setReason(r)}>{r}</Pill>)}</div>
      </Group>
      {reason === "أخرى" && <Field label="اكتب السبب"><Input value={other} onChange={(e) => setOther(e.target.value)} maxLength={200} /></Field>}
      <Group label="المبلغ المدفوع">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(REFUND) as Withdraw["refund"][]).map((k) => <Pill key={k} on={refund === k} onClick={() => setRefund(k)}>{REFUND[k]}</Pill>)}
        </div>
      </Group>
      {refund === "refund" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="المبلغ (ر.س)"><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} maxLength={8} /></Field>
          <Group label="الاسترداد" hint="يصل طلب الاسترداد للمحاسب.">
            <div className="flex flex-wrap gap-2">
              <Pill on={method === "store"} onClick={() => setMethod("store")}>عبر المتجر</Pill>
              <Pill on={method === "bank"} onClick={() => setMethod("bank")}>تحويل بنكي</Pill>
            </div>
          </Group>
        </div>
      )}
      <Group label="مقعده">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(SEAT) as Withdraw["seat"][]).map((k) => <Pill key={k} on={seat === k} onClick={() => setSeat(k)}>{SEAT[k]}</Pill>)}
        </div>
      </Group>
    </Modal>
  );
}

// ---------------------------------------------------------------- التوزيع التلقائي
export function AutoDialog({
  active, groupsCount, apply, pending, error, onClose,
}: Base & { active: Participant[]; groupsCount: number; apply: (plan: string[][]) => void }) {
  const [mode, setMode] = useState<"count" | "size">("count");
  const [n, setN] = useState(String(Math.max(2, groupsCount || 4)));
  const [rules, setRules] = useState({ age: true, newcomers: false, siblings: true });
  const num = Number(latinDigits(n)) || 0;
  const k = mode === "count" ? num : num ? Math.ceil(active.length / num) : 0;
  const valid = k >= 1 && k <= 40 && active.length > 0;
  const preview = !valid ? "—" : mode === "count" ? `حوالي ${Math.round(active.length / k)} في كل مجموعة` : `${k} ${k === 1 ? "مجموعة" : k === 2 ? "مجموعتان" : k <= 10 ? "مجموعات" : "مجموعة"}`;
  return (
    <Modal open onClose={onClose} title="توزيع تلقائي على المجموعات" subtitle={countLabel(active.length)} icon="idea"
      footer={<Foot onClose={onClose} ok={() => apply(autoDistribute(active, mode, num, rules))} okLabel="توزيع" disabled={pending || !valid} />}>
      <FormError error={error} />
      <Group label="طريقة التقسيم">
        <div className="flex flex-wrap gap-2">
          <Pill on={mode === "count"} onClick={() => setMode("count")}>بعدد المجموعات</Pill>
          <Pill on={mode === "size"} onClick={() => setMode("size")}>بحجم المجموعة</Pill>
        </div>
      </Group>
      <div className="grid grid-cols-2 gap-3 items-end">
        <Field label={mode === "count" ? "عدد المجموعات" : "عدد المشاركين في كل مجموعة"}>
          <Input inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} maxLength={3} />
        </Field>
        <div className="flex flex-col gap-1 pb-2"><span className="text-[13px] text-muted">النتيجة</span><b className="text-[15px]">{preview}</b></div>
      </div>
      <Group label="مراعاة" hint="تقارب الأعمار يجمع المتقاربين في المجموعة نفسها، وبدونه تتوزع الأعمار بالتساوي.">
        <div className="flex flex-wrap gap-2">
          <Pill on={rules.age} onClick={() => setRules({ ...rules, age: !rules.age })}>تقارب الأعمار</Pill>
          <Pill on={rules.newcomers} onClick={() => setRules({ ...rules, newcomers: !rules.newcomers })}>توزيع الجدد على المجموعات</Pill>
          <Pill on={rules.siblings} onClick={() => setRules({ ...rules, siblings: !rules.siblings })}>فصل الإخوة</Pill>
        </div>
      </Group>
      <p className="m-0 text-[13px] text-muted">التوزيع يُستبدل بالحالي، وتبقى أسماء المجموعات ومشرفوها بترتيبها. بعده تقدر تنقل أي مشارك يدوياً.</p>
    </Modal>
  );
}

// ---------------------------------------------------------------- المجموعة
export function GroupDialog({
  g, members, people, canManage, save, remove, open, pending, error, onClose,
}: Base & {
  g: PGroup | null; members: Participant[]; people: { id: string; name: string }[]; canManage: boolean;
  save: (name: string, sup: string | null) => void; remove: () => void; open: (p: Participant) => void;
}) {
  const [name, setName] = useState(g?.name ?? "");
  const [sup, setSup] = useState(g?.supervisor_id ?? "");
  return (
    <Modal open onClose={onClose} title={g ? g.name : "مجموعة جديدة"} subtitle={g ? "المشرف والأعضاء" : undefined} icon="users"
      footer={canManage ? (
        <>
          {g && <Button variant="link" onClick={remove} disabled={pending}>حذف المجموعة</Button>}
          <span className="flex-1" />
          <Foot onClose={onClose} ok={() => save(name, sup || null)} okLabel="حفظ" disabled={pending || !name.trim()} />
        </>
      ) : null}>
      <FormError error={error} />
      {canManage ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="اسم المجموعة"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></Field>
          <Field label="مشرف المجموعة" hint="من فريق المشروع.">
            <Select value={sup} onChange={(e) => setSup(e.target.value)}>
              <option value="">بلا مشرف</option>
              {people.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </Select>
          </Field>
        </div>
      ) : <Row k="المشرف" v={g?.supervisor ?? "بلا مشرف"} />}
      {g && (
        <div className="flex flex-col">
          <span className="text-[14px] font-semibold pb-1">الأعضاء ({members.length})</span>
          {members.length === 0 ? <span className="text-[13px] text-muted">لا أعضاء بعد.</span> : (
            <ul className="m-0 p-0 list-none flex flex-col">
              {members.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => open(m)} className="w-full min-h-11 flex items-center justify-between gap-3 border-t border-line text-start bg-transparent cursor-pointer text-navy text-[15px]">
                    <span>{m.name}</span>
                    <span className="text-[13px] text-muted">{m.age ? `${m.age} سنة` : ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- الاستيراد
export function ImportDialog({ projectId, run, pending, error, onClose }: Base & { projectId: string; run: Run }) {
  const [sheet, setSheet] = useState<string[][] | null>(null);
  const [fileName, setFileName] = useState("");
  const [readErr, setReadErr] = useState<string | null>(null);
  const [map, setMap] = useState<Record<number, string>>({});
  const [result, setResult] = useState<{ added: number; review: number; skipped: number; groups: number } | null>(null);
  const head = sheet?.[0] ?? [];
  const body = sheet?.slice(1) ?? [];

  const pick = async (file: File | undefined) => {
    setReadErr(null); setSheet(null); setResult(null);
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setReadErr("حجم الملف أكبر من 5 ميغابايت");
    try {
      const rows = await readSheet(file);
      if (rows.length < 2) return setReadErr("الملف لا يحوي صفوفاً بعد سطر العناوين");
      setFileName(file.name);
      setSheet(rows);
      const m: Record<number, string> = {};
      const used = new Set<string>();
      rows[0].forEach((h, i) => {
        const f = IMPORT_FIELDS.find((x) => !used.has(x.key) && x.guess.test(h));
        if (f) { m[i] = f.key; used.add(f.key); }
      });
      setMap(m);
    } catch (e) {
      setReadErr(e instanceof Error && /[؀-ۿ]/.test(e.message) ? e.message : "تعذّرت قراءة الملف. احفظه بصيغة xlsx أو csv وجرّب مرة أخرى.");
    }
  };
  const hasName = Object.values(map).includes("name");
  const go = () => {
    const rows = body.map((r) => {
      const o: Record<string, string> = {};
      Object.entries(map).forEach(([i, k]) => { if (k) o[k] = (r[Number(i)] ?? "").slice(0, 400); });
      if (o.pay !== undefined) o.pay = payFromText(o.pay);
      if (o.age) o.age = latinDigits(o.age).replace(/[^0-9]/g, "").slice(0, 2);
      if (o.guardian_phone) o.guardian_phone = latinDigits(o.guardian_phone);
      return { name: o.name ?? "", ...o };
    }).filter((x) => x.name.trim());
    run(async () => {
      const r = await importParticipants(projectId, rows);
      if (r.ok) setResult(r.data);
      return r;
    });
  };

  return (
    <Modal open onClose={onClose} title="استيراد مشاركين" subtitle="من ملف Excel أو CSV" icon="upload" size="lg"
      footer={result ? <Button onClick={onClose}>تم</Button> : <Foot onClose={onClose} ok={go} okLabel={body.length ? `استيراد ${body.length}` : "استيراد"} disabled={pending || !sheet || !hasName} />}>
      <FormError error={error ?? readErr} />
      {result ? (
        <div className="flex flex-col gap-2 text-[15px]">
          <p className="m-0"><b>أُضيف {countLabel(result.added)}</b>{result.groups > 0 ? " ووُزِّعوا على المجموعات." : ". وزّعهم على مجموعات من تبويب «المجموعات»."}</p>
          {result.review > 0 && <p className="m-0">{countLabel(result.review)} في «المراجعة»: مكرر أو بيانات ناقصة.</p>}
          {result.skipped > 0 && <p className="m-0 text-muted">تُجوهل {result.skipped} {result.skipped === 1 ? "صف" : "صفوف"} بلا اسم صالح.</p>}
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <span className="text-[14px] font-semibold">الملف</span>
            <label className="inline-flex items-center gap-2 self-start min-h-11 px-4 rounded-[12px] border border-line-strong cursor-pointer text-[14px] font-semibold focus-within:outline-2 focus-within:outline-blue">
              <Icon name="upload" size={18} />
              {fileName || "اختر ملف Excel أو CSV"}
              <input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => pick(e.target.files?.[0])} className="sr-only" />
            </label>
            <span className="text-[13px] text-muted">أول سطر فيه عناوين الأعمدة. المكرر والناقص يظهر في «المراجعة» بدل ما يُضاف مرتين.</span>
          </div>
          {sheet && (
            <div className="flex flex-col gap-2">
              <span className="text-[14px] font-semibold">مطابقة الأعمدة · {countLabel(body.length)} في الملف</span>
              <div className="flex flex-col">
                {head.map((h, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr] gap-3 items-center py-1.5 border-t border-line first:border-t-0">
                    <span className="text-[14px] min-w-0 break-words">{h || `عمود ${i + 1}`}<span className="block text-[13px] text-muted truncate">{body[0]?.[i] ?? ""}</span></span>
                    <Select value={map[i] ?? ""} aria-label={`يقابل ${h}`}
                      onChange={(e) => {
                        const v = e.target.value;
                        const m = Object.fromEntries(Object.entries(map).filter(([, k]) => !v || k !== v));
                        if (v) m[i] = v; else delete m[i];
                        setMap(m);
                      }}>
                      <option value="">تجاهل</option>
                      {IMPORT_FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                    </Select>
                  </div>
                ))}
              </div>
              {!hasName && <span className="text-[13px] text-warning">اختر العمود الذي فيه اسم المشارك.</span>}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- التصدير
export function ExportDialog({ projectId, canHealth, onClose }: { projectId: string; canHealth: boolean; onClose: () => void }) {
  const opts: [string, string][] = [["list", "قائمة المشاركين"], ["groups", "قوائم المجموعات"], ["phones", "أرقام أولياء الأمور"], ...(canHealth ? [["health", "الملف الصحي"] as [string, string]] : [])];
  const [what, setWhat] = useState("list");
  return (
    <Modal open onClose={onClose} title="تصدير المشاركين" icon="export"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <a href={`/projects/${projectId}/participants/export?what=${what}`} download onClick={onClose}
            className="inline-flex items-center justify-center gap-2 rounded-[12px] font-semibold text-[14px] min-h-10 px-4 bg-blue text-white no-underline">
            <Icon name="text" size={18} />ملف إكسل
          </a>
        </>
      }>
      <Group label="ماذا تصدّر">
        <div className="flex flex-wrap gap-2">{opts.map(([k, l]) => <Pill key={k} on={what === k} onClick={() => setWhat(k)}>{l}</Pill>)}</div>
      </Group>
      <p className="m-0 text-[13px] text-muted">
        التصدير حسب ما يحق لك رؤيته، والبيانات الصحية لا تُصدَّر إلا من «الملف الصحي». للطباعة PDF افتح القسم واضغط «تصدير PDF».
      </p>
    </Modal>
  );
}
