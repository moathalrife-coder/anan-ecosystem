"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/ui/Pill";
import { Caption } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/settings/form";
import type { SiteCheck } from "@/lib/data/plans";

type Tpl = { id: string; group_label: string | null; title: string };
type Row = { title: string; ok: boolean | null; note: string; fixer: string };
const FIXERS = ["صاحب الموقع", "قائد المشروع", "مسؤول اللوجستية"] as const;

/** ملخص فحص موقع: كم بنداً فُحص، وكم يحتاج معالجة */
export function siteCheckSummary(type: string | undefined, templates: Tpl[], checks: SiteCheck[]) {
  const titles = new Set([...templates.filter((t) => t.group_label === type).map((t) => t.title), ...checks.map((c) => c.check_title)]);
  const issues = checks.filter((c) => !c.ok).length;
  return { total: titles.size, done: checks.length, issues };
}

export function SiteCheckDialog({ title, type, templates, checks, canCheck, canEditTemplate, pending, onClose, onSave, onAddTpl, onRemoveTpl }: {
  title: string;
  type: string | undefined;
  templates: Tpl[];
  checks: SiteCheck[];
  canCheck: boolean;
  canEditTemplate: boolean;
  pending: boolean;
  onClose: () => void;
  onSave: (rows: { title: string; ok: boolean | null; note?: string; fixer?: (typeof FIXERS)[number] | null }[]) => void;
  onAddTpl: (title: string) => void;
  onRemoveTpl: (id: string) => void;
}) {
  // عنوان البند مفتاحه، فلا نكرر بنداً بنفس العنوان
  const tpl = templates.filter((t, i, a) => t.group_label === type && a.findIndex((x) => x.group_label === type && x.title === t.title) === i);
  const init: Row[] = [
    ...tpl.map((t) => {
      const c = checks.find((x) => x.check_title === t.title);
      return { title: t.title, ok: c ? c.ok : null, note: c?.note ?? "", fixer: c?.fixer ?? "صاحب الموقع" };
    }),
    // بنود فُحصت سابقاً ثم حُذفت من القالب تبقى ظاهرة
    ...checks.filter((c) => !tpl.some((t) => t.title === c.check_title))
      .map((c) => ({ title: c.check_title, ok: c.ok, note: c.note ?? "", fixer: c.fixer ?? "صاحب الموقع" })),
  ];
  const [rows, setRows] = useState<Row[]>(init);
  const [editTpl, setEditTpl] = useState(false);
  const [newItem, setNewItem] = useState("");
  const upd = (i: number, p: Partial<Row>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const done = rows.filter((r) => r.ok !== null).length;

  return (
    <Modal open onClose={onClose} title={`فحص الموقع: ${title}`} subtitle={type ? `قائمة فحص «${type}»` : "اختر نوع الموقع أولاً"} icon="checklist" size="lg"
      footer={
        <div className="flex flex-wrap justify-between gap-2 w-full">
          {canEditTemplate && type ? (
            <Button variant="ghost" onClick={() => setEditTpl((v) => !v)}>
              <Icon name="settings" size={16} />
              {editTpl ? "إنهاء تعديل القالب" : "تعديل قالب الفحص"}
            </Button>
          ) : <span />}
          <span className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>{canCheck ? "إلغاء" : "إغلاق"}</Button>
            {canCheck && (
              <Button disabled={pending || rows.some((r) => r.ok === false && !r.note.trim())}
                onClick={() => onSave(rows.map((r) => ({ title: r.title, ok: r.ok, note: r.note, fixer: r.ok === false ? (r.fixer as (typeof FIXERS)[number]) : null })))}>
                حفظ الفحص
              </Button>
            )}
          </span>
        </div>
      }>
      <div className="flex flex-col gap-4">
        {!type ? (
          <Caption>حدد نوع الموقع في تفاصيله (مدرسة، استراحة، فندق…) لتظهر قائمة فحصه.</Caption>
        ) : (
          <>
            <div className="flex items-center justify-between text-[14px]">
              <span className="text-muted">التقدم</span>
              <b>{done} من {rows.length}</b>
            </div>
            {rows.length === 0 && <Caption>لا بنود في قالب هذا النوع بعد.</Caption>}
            <ul className="flex flex-col gap-2">
              {rows.map((r, i) => {
                const t = tpl.find((x) => x.title === r.title);
                return (
                  <li key={r.title} className="rounded-[12px] border border-line p-3 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex-1 min-w-[160px] font-semibold text-[14.5px]">{r.title}</span>
                      {editTpl && t ? (
                        <Button variant="ghost" disabled={pending} onClick={() => onRemoveTpl(t.id)}>
                          <Icon name="trash" size={16} />
                          حذف من القالب
                        </Button>
                      ) : (
                        <span className="flex gap-2">
                          <Pill on={r.ok === true} onClick={() => upd(i, { ok: r.ok === true ? null : true })} disabled={!canCheck}>سليم</Pill>
                          <Pill on={r.ok === false} onClick={() => upd(i, { ok: r.ok === false ? null : false })} disabled={!canCheck}>يحتاج معالجة</Pill>
                        </span>
                      )}
                    </div>
                    {r.ok === false && !editTpl && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Field label="الملاحظة">
                          <Input value={r.note} onChange={(e) => upd(i, { note: e.target.value })} maxLength={1000} disabled={!canCheck} placeholder="ما الذي يحتاج معالجة؟" />
                        </Field>
                        <Field label="المسؤول عن المعالجة">
                          <Select value={r.fixer} onChange={(e) => upd(i, { fixer: e.target.value })} disabled={!canCheck}>
                            {FIXERS.map((f) => <option key={f}>{f}</option>)}
                          </Select>
                        </Field>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {editTpl && (
              <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                  <Input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="بند فحص جديد" maxLength={200} aria-label="بند فحص جديد" />
                  <Button variant="ghost" disabled={newItem.trim().length < 2 || pending} onClick={() => { onAddTpl(newItem); setNewItem(""); }}>
                    <Icon name="plus" size={16} />
                    إضافة
                  </Button>
                </div>
                <Caption>التعديل هنا يغيّر القالب لكل مشاريع عنان.</Caption>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

/** اختيار توصيات من مكتبة توصيات الإعلام في الإعدادات */
export function MediaRecsDialog({ templates, existing, pending, onClose, onAdd }: {
  templates: Tpl[]; existing: string[]; pending: boolean; onClose: () => void; onAdd: (recs: { title: string; kind: string | null }[]) => void;
}) {
  const avail = templates.filter((t) => !existing.includes(t.title));
  const [sel, setSel] = useState<string[]>([]);
  const groups = [...new Set(avail.map((t) => t.group_label ?? "عام"))];
  return (
    <Modal open onClose={onClose} title="من مكتبة التوصيات" subtitle="توصيات عنان لكل نوع مادة" icon="book"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={sel.length === 0 || pending}
            onClick={() => onAdd(avail.filter((t) => sel.includes(t.id)).map((t) => ({ title: t.title, kind: t.group_label })))}>
            إضافة {sel.length ? `(${sel.length})` : ""}
          </Button>
        </div>
      }>
      <div className="flex flex-col gap-4">
        {avail.length === 0 ? <Caption>كل توصيات المكتبة مضافة لخطتك.</Caption> : groups.map((g) => (
          <Field key={g} label={g}>
            <div className="flex flex-wrap gap-2">
              {avail.filter((t) => (t.group_label ?? "عام") === g).map((t) => (
                <Pill key={t.id} on={sel.includes(t.id)} onClick={() => setSel((s) => (s.includes(t.id) ? s.filter((x) => x !== t.id) : [...s, t.id]))}>{t.title}</Pill>
              ))}
            </div>
          </Field>
        ))}
        <Caption>المكتبة يديرها مدير المشاريع من الإعدادات، وتقدر تضيف توصياتك الخاصة في الخطة.</Caption>
      </div>
    </Modal>
  );
}
