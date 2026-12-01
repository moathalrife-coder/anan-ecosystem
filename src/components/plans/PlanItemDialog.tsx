"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Caption } from "@/components/ui/Card";
import { CoreMark, OptMark, Field, Input, Select, Textarea } from "@/components/settings/form";
import {
  SITUATIONS, fieldShown, missingCore,
  type FieldDef, type PartDef, type PlanData, type PlanItem, type SubField,
} from "@/lib/plans";

export type Sources = { goals: string[]; committees: string[] };

/** نافذة عنصر خطة: تبني الحقول من تعريف الجزء */
export function PlanItemDialog({
  part, item, meetings, sources, defaults, editable, pending, onClose, onSave, onDelete,
}: {
  part: PartDef;
  item: PlanItem | null;
  meetings: { id: string; label: string }[];
  sources: Sources;
  /** قيم ابتدائية لعنصر جديد (اللقاء المختار، والعدد المحسوب…) */
  defaults?: { meeting?: string | null; data?: PlanData; title?: string };
  editable: boolean;
  pending: boolean;
  onClose: () => void;
  onSave: (title: string, meeting: string | null, data: PlanData) => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? defaults?.title ?? "");
  const [meeting, setMeeting] = useState(item?.meeting_id ?? defaults?.meeting ?? "");
  const [vals, setVals] = useState<PlanData>(item?.data ?? defaults?.data ?? {});
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (k: string, v: PlanData[string] | undefined) =>
    setVals((x) => {
      const n = { ...x };
      if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) delete n[k];
      else n[k] = v;
      return n;
    });

  const missing = missingCore(part, { title, meeting_id: meeting || null, data: vals });

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? (editable ? `تعديل: ${item.title}` : item.title) : `إضافة ${part.itemLabel}`}
      subtitle={part.label}
      icon={editable ? "edit" : "view"}
      size="lg"
      footer={
        editable ? (
          <div className={`flex flex-wrap gap-2 w-full ${onDelete ? "justify-between" : "justify-end"}`}>
            {onDelete && (confirmDel ? (
              <Button className="bg-danger! hover:bg-danger!" onClick={onDelete} disabled={pending}>
                <Icon name="trash" size={16} />
                تأكيد الحذف
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => setConfirmDel(true)}>
                <Icon name="trash" size={16} />
                حذف
              </Button>
            ))}
            <span className="flex gap-2 items-center flex-wrap justify-end">
              {missing.length > 0 && title.trim().length >= 2 && (
                <span className="text-[13px] text-accent-text">ينقص: {missing.join("، ")}</span>
              )}
              <Button variant="ghost" onClick={onClose}>إلغاء</Button>
              <Button disabled={title.trim().length < 2 || pending} onClick={() => onSave(title.trim(), meeting || null, vals)}>
                {item ? "حفظ" : "إضافة"}
              </Button>
            </span>
          </div>
        ) : (
          <div className="flex justify-end"><Button variant="ghost" onClick={onClose}>إغلاق</Button></div>
        )
      }
    >
      <PlanItemBody part={part} meetings={meetings} sources={sources} editable={editable}
        title={title} setTitle={setTitle} meeting={meeting} setMeeting={setMeeting} vals={vals} set={set} />
    </Modal>
  );
}

/** حقول عنصر الخطة: الأساسي ظاهر، والاختياري تحت «تفاصيل إضافية». تستخدمها النافذة وصفحة اللقاء */
export function PlanItemBody({
  part, meetings, sources, editable, title, setTitle, meeting, setMeeting, vals, set, hideMeeting, hideLegend,
}: {
  part: PartDef;
  meetings: { id: string; label: string }[];
  sources: Sources;
  editable: boolean;
  title: string;
  setTitle: (t: string) => void;
  meeting: string;
  setMeeting: (m: string) => void;
  vals: PlanData;
  set: (k: string, v: PlanData[string] | undefined) => void;
  /** اللقاء محدد من الصفحة نفسها */
  hideMeeting?: boolean;
  hideLegend?: boolean;
}) {
  const [more, setMore] = useState(false);
  const withMeeting = part.meeting && !hideMeeting;
  const shown = part.fields.filter((f) => fieldShown(f, vals));
  const coreFields = shown.filter((f) => f.core);
  const optFields = shown.filter((f) => !f.core);
  const optMeeting = withMeeting && !part.meetingCore;
  const optCount = optFields.length + (optMeeting ? 1 : 0);
  const optFilled = optFields.filter((f) => vals[f.key] !== undefined).length + (optMeeting && meeting ? 1 : 0);
  const meetingField = (
    <Field label="اللقاء" core={part.meetingCore} optional={!part.meetingCore} hint={meetings.length === 0 ? "لا لقاءات في الجدول بعد." : undefined}>
      <Select value={meeting} onChange={(e) => setMeeting(e.target.value)}>
        <option value="">غير مرتبط بلقاء</option>
        {meetings.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </Select>
    </Field>
  );
  const renderField = (f: FieldDef) => (
    <div key={f.key} className={wide(f) ? "sm:col-span-2" : ""}>
      <FieldInput f={f} value={vals[f.key]} set={(v) => set(f.key, v)} sources={sources} editable={editable} />
    </div>
  );
  return (
    <fieldset disabled={!editable} className="flex flex-col gap-4 border-0 p-0 m-0 min-w-0">
      {!editable && <Caption>هذا الجزء مرفوع أو معتمد، فهو للقراءة فقط.</Caption>}
      {editable && !hideLegend && (
        <p className="m-0 flex items-center gap-2 text-[13px] text-muted">
          <span className="inline-flex items-center gap-2"><CoreMark /> أساسي</span>
          <span className="inline-flex items-center gap-2 ms-3"><OptMark /> اختياري، تحت «تفاصيل إضافية»</span>
        </p>
      )}
      <div className={`grid grid-cols-1 gap-3 ${hideMeeting ? "" : "sm:grid-cols-2"}`}>
        <div className={withMeeting && part.meetingCore ? "" : "sm:col-span-2"}>
          <Field label={part.titleLabel} core>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder={part.titlePlaceholder} />
          </Field>
        </div>
        {withMeeting && part.meetingCore && meetingField}
        {coreFields.map(renderField)}
      </div>
      {optCount > 0 && (
        <div className="rounded-[14px] border border-line">
          <button type="button" onClick={() => setMore((x) => !x)} aria-expanded={more}
            className="w-full flex items-center gap-3 px-4 min-h-12 bg-transparent border-0 cursor-pointer text-start font-[inherit] text-navy disabled:cursor-pointer">
            <Icon name="chevron-down" size={18} className={`transition-transform ${more ? "rotate-180" : ""}`} />
            <span className="font-semibold text-[14.5px]">تفاصيل إضافية</span>
            <span className="text-[13px] text-muted">
              {optCount} {optCount > 2 && optCount < 11 ? "حقول" : "حقلاً"}{optFilled > 0 ? ` · معبّأ ${optFilled}` : " · اختيارية"}
            </span>
          </button>
          {more && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-4 pb-4 pt-1 border-t border-line">
              {optMeeting && meetingField}
              {optFields.map(renderField)}
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}

const wide = (f: FieldDef) => ["textarea", "multi", "list", "rows"].includes(f.type) || (f.type === "select" && f.options.length > 3);

function FieldInput({ f, value, set, sources, editable }: {
  f: FieldDef;
  value: PlanData[string] | undefined;
  set: (v: PlanData[string] | undefined) => void;
  sources: Sources;
  editable: boolean;
}) {
  const s = typeof value === "string" ? value : "";
  const arr = Array.isArray(value) ? (value as string[]) : [];
  switch (f.type) {
    case "select": {
      const sit = f.key === "situation_kind" ? SITUATIONS.find((x) => x.label === s)?.hint : undefined;
      return (
        <Field label={f.label} core={f.core} optional={!f.core} hint={sit ?? f.hint}>
          <div className="flex flex-wrap gap-2">
            {f.options.map((o) => <Pill key={o} on={s === o} onClick={() => set(s === o ? undefined : o)} disabled={!editable}>{o}</Pill>)}
          </div>
        </Field>
      );
    }
    case "multi":
      return <MultiInput f={f} value={arr} set={set} sources={sources} editable={editable} />;
    case "list":
      return (
        <Field label={f.label} core={f.core} optional={!f.core} hint={f.hint}>
          <ListInput value={arr} set={set} addLabel={f.addLabel} placeholder={f.placeholder} max={f.max ?? 20} editable={editable} />
        </Field>
      );
    case "rows":
      return (
        <Field label={f.label} core={f.core} optional={!f.core} hint={f.hint}>
          <RowsInput value={Array.isArray(value) ? (value as Record<string, string>[]) : []} set={set}
            fields={f.fields} addLabel={f.addLabel} rowLabel={f.rowLabel} max={f.max ?? 20} editable={editable} />
        </Field>
      );
    case "textarea":
      return (
        <Field label={f.label} core={f.core} optional={!f.core} hint={f.hint}>
          <Textarea value={s} onChange={(e) => set(e.target.value)} placeholder={f.placeholder} maxLength={4000} />
        </Field>
      );
    default:
      return (
        <Field label={f.label} core={f.core} optional={!f.core} hint={f.hint}>
          <Input type={f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "time" ? "time" : "text"}
            inputMode={f.type === "number" ? "decimal" : undefined} min={f.type === "number" ? 0 : undefined}
            value={s} onChange={(e) => set(e.target.value)} placeholder={f.placeholder} maxLength={300} />
        </Field>
      );
  }
}

function MultiInput({ f, value, set, sources, editable }: {
  f: Extract<FieldDef, { type: "multi" }>;
  value: string[];
  set: (v: string[]) => void;
  sources: Sources;
  editable: boolean;
}) {
  const [extra, setExtra] = useState("");
  const base = f.source ? sources[f.source] : f.options ?? [];
  const opts = [...base, ...value.filter((v) => !base.includes(v))];
  const toggle = (o: string) => set(value.includes(o) ? value.filter((x) => x !== o) : [...value, o]);
  const add = () => {
    const t = extra.trim();
    if (t.length > 1 && !value.includes(t)) set([...value, t]);
    setExtra("");
  };
  const empty = f.source === "goals" ? "لا أهداف في بطاقة المشروع." : f.source === "committees" ? "لا لجان أخرى مفعّلة." : "";
  return (
    <Field label={f.label} core={f.core} optional={!f.core} hint={f.hint}>
      <div className="flex flex-col gap-2">
        {opts.length === 0 && empty ? <span className="text-[13px] text-muted">{empty}</span> : (
          <div className="flex flex-wrap gap-2">
            {opts.map((o) => <Pill key={o} on={value.includes(o)} onClick={() => toggle(o)} disabled={!editable}>{o}</Pill>)}
          </div>
        )}
        {f.free && editable && (
          <div className="flex gap-2">
            <Input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="خيار آخر" maxLength={200} aria-label={`إضافة إلى ${f.label}`}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
            <Button variant="ghost" onClick={add} disabled={extra.trim().length < 2}>
              <Icon name="plus" size={16} />
              إضافة
            </Button>
          </div>
        )}
      </div>
    </Field>
  );
}

function ListInput({ value, set, addLabel, placeholder, max, editable }: {
  value: string[]; set: (v: string[]) => void; addLabel: string; placeholder?: string; max: number; editable: boolean;
}) {
  const rows = value.length ? value : editable ? [""] : [];
  const upd = (i: number, t: string) => set(rows.map((r, k) => (k === i ? t : r)));
  return (
    <div className="flex flex-col gap-2">
      {rows.length === 0 && <span className="text-[13px] text-muted">لا شيء.</span>}
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="w-6 text-center text-[13px] text-muted flex-none">{i + 1}</span>
          <Input value={r} onChange={(e) => upd(i, e.target.value)} placeholder={placeholder} maxLength={500} aria-label={`${addLabel} ${i + 1}`} />
          {editable && (
            <button type="button" onClick={() => set(rows.filter((_, k) => k !== i))} aria-label={`حذف ${addLabel} ${i + 1}`}
              className="w-10 h-10 flex-none rounded-[10px] inline-flex items-center justify-center text-muted hover:text-danger hover:bg-page cursor-pointer">
              <Icon name="close" size={18} />
            </button>
          )}
        </div>
      ))}
      {editable && rows.length < max && (
        <span>
          <Button variant="ghost" onClick={() => set([...rows, ""])}>
            <Icon name="plus" size={16} />
            {addLabel}
          </Button>
        </span>
      )}
    </div>
  );
}

function RowsInput({ value, set, fields, addLabel, rowLabel, max, editable }: {
  value: Record<string, string>[]; set: (v: Record<string, string>[]) => void;
  fields: SubField[]; addLabel: string; rowLabel: string; max: number; editable: boolean;
}) {
  const rows = value.length ? value : editable ? [{}] : [];
  const upd = (i: number, k: string, v: string) => set(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const hasCore = fields.some((x) => x.core) && fields.some((x) => !x.core);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const sub = (s: SubField, r: Record<string, string>, i: number) => (
    <div key={s.key} className={s.type === "select" && s.options.length > 3 ? "sm:col-span-2" : ""}>
      <Field label={s.label} core={hasCore && s.core} optional={hasCore && !s.core}>
        {s.type === "select" ? (
          <div className="flex flex-wrap gap-2">
            {s.options.map((o) => (
              <Pill key={o} on={r[s.key] === o} onClick={() => upd(i, s.key, r[s.key] === o ? "" : o)} disabled={!editable}>{o}</Pill>
            ))}
          </div>
        ) : (
          <Input type={s.type === "number" ? "number" : "text"} inputMode={s.type === "number" ? "decimal" : undefined}
            min={s.type === "number" ? 0 : undefined} value={r[s.key] ?? ""} onChange={(e) => upd(i, s.key, e.target.value)}
            placeholder={s.type === "text" ? s.placeholder : undefined} maxLength={500} />
        )}
      </Field>
    </div>
  );
  return (
    <div className="flex flex-col gap-3">
      {rows.length === 0 && <span className="text-[13px] text-muted">لا شيء.</span>}
      {rows.map((r, i) => (
        <div key={i} className="rounded-[12px] border border-line bg-page/60 p-3 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-semibold text-[14px]">
              <Icon name="flag" size={16} className="text-blue" />
              {rowLabel} {i + 1}
            </span>
            {editable && (
              <button type="button" onClick={() => set(rows.filter((_, k) => k !== i))} aria-label={`حذف ${rowLabel} ${i + 1}`}
                className="w-10 h-10 rounded-[10px] inline-flex items-center justify-center text-muted hover:text-danger hover:bg-surface cursor-pointer">
                <Icon name="trash" size={18} />
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(hasCore ? fields.filter((x) => x.core) : fields).map((s) => sub(s, r, i))}
          </div>
          {hasCore && (
            <>
              <button type="button" onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))} aria-expanded={!!open[i]}
                className="self-start inline-flex items-center gap-1.5 bg-transparent border-0 p-0 cursor-pointer font-[inherit] text-[13px] font-semibold text-blue">
                <Icon name="chevron-down" size={16} className={`transition-transform ${open[i] ? "rotate-180" : ""}`} />
                {fields.filter((x) => !x.core).map((x) => x.label).join(" و")}
              </button>
              {open[i] && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {fields.filter((x) => !x.core).map((s) => sub(s, r, i))}
                </div>
              )}
            </>
          )}
        </div>
      ))}
      {editable && rows.length < max && (
        <span>
          <Button variant="ghost" onClick={() => set([...rows, {}])}>
            <Icon name="plus" size={16} />
            {addLabel}
          </Button>
        </span>
      )}
    </div>
  );
}
